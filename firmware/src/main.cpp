// Reads the cord encoder at 100 Hz and streams cord position to the server.
// The server does all the rep analysis and replies with text for the OLED.
// WiFi setup (BLE and the setup hotspot) is in setup_portal.cpp.
#include <Arduino.h>
#include <vector>
#include <algorithm>
#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <Preferences.h>
#include <Wire.h>
#include <Adafruit_SSD1306.h>
#include <soc/soc_caps.h>
#include <esp_system.h>
#if SOC_PCNT_SUPPORTED
#include <ESP32Encoder.h>
#endif
#include "ca_roots.h"
#include "config.h"
#include "secrets.h"
#include "tracker.h"

struct Sample {
  uint32_t ms;
  float mm;
};

#if SOC_PCNT_SUPPORTED
ESP32Encoder encoder;
int64_t encoderCount() { return encoder.getCount(); }
#else
// ESP32-C3 has no pulse counter, so quadrature is decoded in a GPIO interrupt on both pins.
volatile int32_t isrCount = 0;
volatile uint8_t lastAB = 0;
void IRAM_ATTR onEncoderEdge() {
  static const int8_t step[16] = {0, -1, 1, 0, 1, 0, 0, -1, -1, 0, 0, 1, 0, 1, -1, 0};
  uint8_t ab = (digitalRead(PIN_ENC_A) << 1) | digitalRead(PIN_ENC_B);
  isrCount += step[(lastAB << 2) | ab];
  lastAB = ab;
}
int64_t encoderCount() { return isrCount; }
#endif
Adafruit_SSD1306 display(128, 64, &Wire, -1);
bool displayOk = false;
QueueHandle_t samples;
// Held by loop() except while an upload waits on the server, so displayTask can redraw during the
// wait but never reads state that loop() is changing.
SemaphoreHandle_t stateLock;
String serverText;   // the server's last reply, shown big once it answers
String serverError;  // set when the server answers with an error code
bool serverOk = false;  // the last POST got a 200
uint32_t serverOkAt = 0;  // when it last did, 0 = not since joining WiFi
// One failed POST is common (a dropped keep-alive connection is retried on the next send), so
// the screen only switches to "Connecting to server" or the error after this long without a 200.
#define SERVER_GRACE_MS 3000
String pendingBody;
Preferences prefs;
std::vector<String> seenSsids;  // from the last scan, offered on the setup page
// Kept between POSTs: a TLS handshake takes too long to repeat 5 times a second.
WiFiClientSecure tls;
HTTPClient http;

// Saved WiFi networks, in NVS (namespace "wifi": n, s0..s4, p0..p4).
SavedNetwork nets[MAX_NETWORKS];
bool badPassword[MAX_NETWORKS];  // the network refused the password, so others are tried first
int netCount = 0;

WifiState wifiState = WIFI_NONE;
int joining = 0;       // index into nets of the network being joined or joined
int blindNext = 0;     // round robin for networks the scan didn't see (hidden SSIDs)
uint32_t stateAt = 0;  // when wifiState last changed
bool triedOnce = false;  // the first join attempt has finished, so BLE can decide whether to open
volatile uint8_t disconnectReason = 0;
uint8_t lastReason = 0;      // last real failure reason in this join attempt
int joinFailures = 0, passwordFailures = 0;
uint32_t rejoinAt = 0;       // when to call WiFi.begin again after a failed try, 0 = not pending
int32_t joinChannel = 0;
uint8_t joinBssid[6];
bool joinWithBssid = false;
uint32_t goodSince = 0;      // when the joined network last went from weak to good
float rssiAvg = -100;
// Health sent to the server every STATUS_INTERVAL_MS, to tell a failing supply from a weak signal.
int joins = 0, postFails = 0;  // since boot
uint8_t dropReason = 0;        // why the joined network last dropped
uint32_t postMsMax = 0;        // slowest POST since the last status
uint32_t lastStatus = 0;
float vbatMin = 99;            // lowest battery reading since the last status

float positionMm() {
  return encoderCount() * MM_PER_COUNT * ENCODER_DIRECTION;
}

void checkButton(uint32_t now) {
  static uint32_t pressedAt = 0;
  static bool handled = false;
  if (digitalRead(PIN_CONFIG_BUTTON) == HIGH) {
    pressedAt = 0;
    handled = false;
  } else if (!pressedAt) {
    pressedAt = now;
  } else if (!handled && now - pressedAt >= CONFIG_HOLD_MS) {
    handled = true;
    configToggle = true;
  }
}

// Runs in its own task so HTTP requests never delay sampling or miss a button press.
void sampleTask(void *) {
  TickType_t wake = xTaskGetTickCount();
  for (;;) {
    checkButton(millis());
    Sample s = {millis(), positionMm()};
    if (xQueueSend(samples, &s, 0) != pdTRUE) {  // queue full: drop the oldest sample
      Sample oldest;
      xQueueReceive(samples, &oldest, 0);
      xQueueSend(samples, &s, 0);
    }
    vTaskDelayUntil(&wake, pdMS_TO_TICKS(SAMPLE_INTERVAL_MS));
  }
}

void loadNetworks() {
  netCount = min((int)prefs.getUChar("n", 0), MAX_NETWORKS);
  for (int i = 0; i < netCount; i++) {
    nets[i].ssid = prefs.getString(("s" + String(i)).c_str(), "");
    nets[i].password = prefs.getString(("p" + String(i)).c_str(), "");
  }
  if (!netCount && prefs.isKey("ssid")) {  // firmware before multi-WiFi kept a single network
    nets[0] = {prefs.getString("ssid", ""), prefs.getString("password", "")};
    netCount = 1;
  }
  if (!netCount && strlen(WIFI_SSID) && strcmp(WIFI_SSID, "your-wifi")) {  // secrets.h first-boot default
    nets[0] = {WIFI_SSID, WIFI_PASSWORD};
    netCount = 1;
  }
  for (int i = 0; i < MAX_NETWORKS; i++) badPassword[i] = false;
}

void saveNetworks() {
  prefs.putUChar("n", netCount);
  for (int i = 0; i < MAX_NETWORKS; i++) {
    String s = "s" + String(i), p = "p" + String(i);
    if (i < netCount) {
      prefs.putString(s.c_str(), nets[i].ssid);
      prefs.putString(p.c_str(), nets[i].password);
    } else {
      prefs.remove(s.c_str());
      prefs.remove(p.c_str());
    }
  }
  prefs.remove("ssid");
  prefs.remove("password");
}

bool isWrongPassword(uint8_t r) {
  return r == WIFI_REASON_AUTH_FAIL || r == WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT || r == WIFI_REASON_HANDSHAKE_TIMEOUT;
}

void setWifiState(WifiState st) {
  wifiState = st;
  stateAt = millis();
}

void startScan() {
  serverOk = false;
  serverOkAt = 0;
  if (!netCount) return setWifiState(WIFI_NONE);
  WiFi.disconnect();
  WiFi.scanNetworks(true);
  setWifiState(WIFI_SCAN);
}

void beginJoin() {
  disconnectReason = 0;
  WiFi.begin(nets[joining].ssid.c_str(), nets[joining].password.c_str(), joinChannel, joinWithBssid ? joinBssid : nullptr);
}

void join(int i, int32_t channel, const uint8_t *bssid) {
  joining = i;
  joinChannel = channel;
  joinWithBssid = bssid != nullptr;
  if (bssid) memcpy(joinBssid, bssid, 6);
  joinFailures = passwordFailures = 0;
  lastReason = 0;
  rejoinAt = 0;
  beginJoin();
  setWifiState(WIFI_JOIN);
  Serial.printf("joining %s\n", nets[i].ssid.c_str());
}

// The saved network with the strongest signal in the scan. One that refused its password
// is picked only if no other saved network is in range.
int pickNetwork(int found, int32_t &channel, uint8_t *bssid) {
  int best = -1, bestNet = -1;
  for (int i = 0; i < found; i++) {
    for (int j = 0; j < netCount; j++) {
      if (WiFi.SSID(i) != nets[j].ssid) continue;
      bool better = best < 0 || (badPassword[bestNet] && !badPassword[j]) ||
                    (badPassword[bestNet] == badPassword[j] && WiFi.RSSI(i) > WiFi.RSSI(best));
      if (better) best = i, bestNet = j;
    }
  }
  if (best >= 0) {
    channel = WiFi.channel(best);
    memcpy(bssid, WiFi.BSSID(best), 6);
  }
  return bestNet;
}

// Non-blocking: scan, join the strongest saved network, rescan when the link drops.
void wifiTick() {
  uint32_t now = millis();
  switch (wifiState) {
    case WIFI_NONE:
      break;
    case WIFI_SCAN: {
      int found = WiFi.scanComplete();
      if (found == WIFI_SCAN_RUNNING) break;
      int32_t channel = 0;
      uint8_t bssid[6];
      int net = found > 0 ? pickNetwork(found, channel, bssid) : -1;
      seenSsids.clear();
      for (int i = 0; i < found && seenSsids.size() < 12; i++) {
        String name = WiFi.SSID(i);
        if (name.length() && std::find(seenSsids.begin(), seenSsids.end(), name) == seenSsids.end()) seenSsids.push_back(name);
      }
      WiFi.scanDelete();
      if (net >= 0) join(net, channel, bssid);
      else join(blindNext++ % netCount, 0, nullptr);  // maybe hidden, a miss fails in a few seconds
      break;
    }
    case WIFI_JOIN: {
      if (WiFi.status() == WL_CONNECTED) {
        badPassword[joining] = false;
        rssiAvg = WiFi.RSSI();
        goodSince = 0;
        triedOnce = true;
        joins++;
        setWifiState(WIFI_UP);
        Serial.printf("joined %s %d dBm\n", nets[joining].ssid.c_str(), WiFi.RSSI());
        break;
      }
      // One failed try is normal (handshake timeouts, our own disconnect echoing back as
      // ASSOC_LEAVE), so the attempt keeps retrying until WIFI_JOIN_MS. It ends early only on
      // two password failures, or when the network isn't there twice.
      uint8_t r = disconnectReason;
      if (r) {
        disconnectReason = 0;
        if (r != WIFI_REASON_ASSOC_LEAVE) {
          lastReason = r;
          joinFailures++;
          if (isWrongPassword(r)) passwordFailures++;
          Serial.printf("join %s try failed, reason %u\n", nets[joining].ssid.c_str(), r);
          rejoinAt = now + 500;
        }
      }
      bool notThere = lastReason == WIFI_REASON_NO_AP_FOUND && joinFailures >= 2;
      if (passwordFailures >= 2 || notThere || now - stateAt >= WIFI_JOIN_MS) {
        bool wrong = passwordFailures >= 2;
        Serial.printf("join %s failed, reason %u\n", nets[joining].ssid.c_str(), lastReason);
        WiFi.disconnect();
        badPassword[joining] = wrong;
        triedOnce = true;
        setWifiState(wrong ? WIFI_BAD_PASSWORD : WIFI_WAIT);
      } else if (rejoinAt && (int32_t)(now - rejoinAt) >= 0) {
        rejoinAt = 0;
        beginJoin();
      }
      break;
    }
    case WIFI_UP:
      if (WiFi.status() != WL_CONNECTED) {
        dropReason = disconnectReason;
        Serial.printf("wifi dropped, reason %u\n", dropReason);
        startScan();  // rescan: another saved network may be stronger now
      }
      else {
        rssiAvg += (WiFi.RSSI() - rssiAvg) * 0.1f;
        if (rssiAvg < WEAK_RSSI_DBM) goodSince = 0;
        else if (!goodSince) goodSince = now ? now : 1;
      }
      break;
    case WIFI_WAIT:
    case WIFI_BAD_PASSWORD:
      if (now - stateAt >= WIFI_RETRY_MS) startScan();
      break;
  }
}

String statusJson();

void sendSamples() {
  if (configMode || WiFi.status() != WL_CONNECTED) return;  // the queue holds samples until then

  // A failed batch stays in pendingBody and is sent again. The server ignores duplicates.
  if (pendingBody.isEmpty()) {
    String body = "{\"samples\":[";
    Sample s;
    int count = 0;
    while (count < MAX_BATCH && xQueueReceive(samples, &s, 0) == pdTRUE) {
      if (count++) body += ',';
      body += '[' + String(s.ms) + ',' + String(s.mm, 2) + ']';
    }
    if (!count) return;
    body += ']';
    if (millis() - lastStatus >= STATUS_INTERVAL_MS) {
      lastStatus = millis();
      body += ",\"status\":" + statusJson();
    }
    pendingBody = body + '}';
  }

  tls.setCACert(CA_ROOTS);
  tls.setHandshakeTimeout(5);
  http.setReuse(true);
  http.begin(tls, SERVER_URL "/api/samples");
  http.setConnectTimeout(5000);
  http.setTimeout(5000);
  http.addHeader("Content-Type", "application/json");
  uint32_t t0 = millis();
  xSemaphoreGive(stateLock);
  int code = http.POST(pendingBody);
  xSemaphoreTake(stateLock, portMAX_DELAY);
  postMsMax = max(postMsMax, millis() - t0);
  if (code > 0) pendingBody = "";  // negative codes mean it never reached the server
  serverOk = code == 200;
  if (serverOk) serverText = http.getString(), serverOkAt = millis();
  else postFails++, Serial.printf("POST failed: %d %s\n", code, http.errorToString(code).c_str());
  serverError = code > 0 && !serverOk ? "Server\nerror " + String(code) : "";
  http.end();
}

#ifdef PIN_VBAT_ADC
// Battery voltage from the divider on the PCB, averaged over 8 reads.
float batteryVolts() {
  uint32_t mv = 0;
  for (int i = 0; i < 8; i++) mv += analogReadMilliVolts(PIN_VBAT_ADC);
  float v = mv / 8 * 2 / 1000.0f;
  vbatMin = min(vbatMin, v);
  return v;
}
// Rough charge left: 3.3 V empty, 4.2 V full, linear in between.
int batteryPercent(float v) { return constrain((int)((v - 3.3f) / 0.9f * 100), 0, 100); }
// TP4056 status: "charging", "full", or "" when USB is unplugged.
const char *chargeState() {
  if (digitalRead(PIN_CHRG) == LOW) return "charging";
  if (digitalRead(PIN_STDBY) == LOW) return "full";
  return "";
}
#endif

const char *resetReason() {
  switch (esp_reset_reason()) {
    case ESP_RST_POWERON: return "power on";
    case ESP_RST_BROWNOUT: return "brownout";
    case ESP_RST_SW: return "restart";
    case ESP_RST_PANIC: return "crash";
    case ESP_RST_INT_WDT: case ESP_RST_TASK_WDT: case ESP_RST_WDT: return "watchdog";
    case ESP_RST_EXT: return "reset pin";
    case ESP_RST_DEEPSLEEP: return "deep sleep";
    case ESP_RST_USB: return "usb";
    default: return "other";
  }
}

// {"reset","uptime_s","rssi","joins","drop_reason","post_fails","post_ms_max","queued","heap"[,"vbat","vbat_min","charge"]}
String statusJson() {
  char buf[320];
  int n = snprintf(buf, sizeof buf,
                   "{\"reset\":\"%s\",\"uptime_s\":%lu,\"rssi\":%d,\"joins\":%d,\"drop_reason\":%u,"
                   "\"post_fails\":%d,\"post_ms_max\":%lu,\"queued\":%u,\"heap\":%lu",
                   resetReason(), millis() / 1000, (int)rssiAvg, joins, dropReason, postFails, postMsMax,
                   uxQueueMessagesWaiting(samples), ESP.getFreeHeap());
  postMsMax = 0;
#ifdef PIN_VBAT_ADC
  float v = batteryVolts();
  n += snprintf(buf + n, sizeof buf - n, ",\"vbat\":%.2f,\"vbat_min\":%.2f,\"charge\":\"%s\"", v, vbatMin, chargeState());
  vbatMin = 99;
#endif
  snprintf(buf + n, sizeof buf - n, "}");
  return buf;
}

int signalBars(float rssi) {
  return rssi >= -55 ? 4 : rssi >= -65 ? 3 : rssi >= WEAK_RSSI_DBM ? 2 : rssi > -100 ? 1 : 0;
}

// Four bars in the top right corner, outlined when empty.
void drawBars(int bars) {
  for (int i = 0; i < 4; i++) {
    int h = 2 + i * 2, x = 113 + i * 4;
    if (i < bars) display.fillRect(x, 8 - h, 3, h, SSD1306_WHITE);
    else display.drawPixel(x + 1, 7, SSD1306_WHITE);
  }
}

// What the big area shows instead of the server text, or "" when the server is answering.
String statusText() {
  if (configMode) {
    int32_t ms = configEnd - millis();
    uint32_t left = ms > 0 ? ms / 1000 : 0;
    char buf[48];
    snprintf(buf, sizeof buf, "Setup %lu:%02lu\n", left / 60, left % 60);
    return String(buf) + "WiFi " + apName + "\nor use the app";
  }
  switch (wifiState) {
    case WIFI_NONE: return "No saved\nWiFi\nSet up in app";
    case WIFI_SCAN:
    case WIFI_WAIT: return "Searching\nWiFi";
    case WIFI_JOIN: return "Joining\n" + nets[joining].ssid;
    case WIFI_BAD_PASSWORD: return "Wrong\npassword\n" + nets[joining].ssid;
    case WIFI_UP: break;
  }
  bool recent = serverOkAt && millis() - serverOkAt < SERVER_GRACE_MS;
  if (!serverOk && !recent) return serverError.isEmpty() ? "Connecting\nto server" : serverError;
  return "";
}

// Lines of up to 10 characters print large, longer ones small, so nothing wraps mid-word.
void printLines(const String &text) {
  int from = 0;
  while (from <= (int)text.length()) {
    int nl = text.indexOf('\n', from);
    if (nl < 0) nl = text.length();
    String line = text.substring(from, nl);
    display.setTextSize(line.length() <= 10 ? 2 : 1);
    display.println(line);
    from = nl + 1;
  }
}

void drawDisplay() {
  if (!displayOk) return;
  display.clearDisplay();
  display.setTextSize(1);
  display.setCursor(0, 0);
  bool up = wifiState == WIFI_UP;
  if (up && millis() - stateAt < IP_SHOW_MS) {
    display.print(WiFi.localIP().toString());
  } else if (up) {
    display.printf("%-11.11s%4ddBm", nets[joining].ssid.c_str(), (int)rssiAvg);
  } else {
    display.print("No WiFi");
  }
  drawBars(up ? signalBars(rssiAvg) : 0);
  display.setCursor(0, 8);
#ifdef PIN_VBAT_ADC
  display.printf("pos %.0f mm  bat %d%%\n%s\n", positionMm(), batteryPercent(batteryVolts()), chargeState());
#else
  display.printf("pos %.0f mm\n\n", positionMm());
#endif
  String status = statusText();
  printLines(status.isEmpty() ? serverText : status);
  display.display();
}

// Redraws the OLED 5 times a second, also while loop() waits on an upload.
void displayTask(void *) {
  for (;;) {
    xSemaphoreTake(stateLock, portMAX_DELAY);
    drawDisplay();
    xSemaphoreGive(stateLock);
    vTaskDelay(pdMS_TO_TICKS(SEND_INTERVAL_MS));
  }
}

void setup() {
  Serial.begin(115200);
  Serial.printf("reset reason: %s\n", resetReason());
  pinMode(PIN_CONFIG_BUTTON, INPUT_PULLUP);
#ifdef PIN_VBAT_ADC
  pinMode(PIN_CHRG, INPUT_PULLUP);
  pinMode(PIN_STDBY, INPUT_PULLUP);
#endif

  // E38S6G5 outputs are NPN open collector, so they need pull-ups (add external
  // 4.7k to 3V3 if the weak internal ones miss counts at speed).
#if SOC_PCNT_SUPPORTED
  ESP32Encoder::useInternalWeakPullResistors = puType::up;
  encoder.attachFullQuad(PIN_ENC_A, PIN_ENC_B);
  encoder.clearCount();
#else
  pinMode(PIN_ENC_A, INPUT_PULLUP);
  pinMode(PIN_ENC_B, INPUT_PULLUP);
  lastAB = (digitalRead(PIN_ENC_A) << 1) | digitalRead(PIN_ENC_B);
  attachInterrupt(PIN_ENC_A, onEncoderEdge, CHANGE);
  attachInterrupt(PIN_ENC_B, onEncoderEdge, CHANGE);
#endif

  Wire.begin(PIN_SDA, PIN_SCL);
  displayOk = display.begin(SSD1306_SWITCHCAPVCC, OLED_ADDRESS);
  if (displayOk) display.setTextColor(SSD1306_WHITE);
  else Serial.println("OLED not found, continuing without it");

  WiFi.persistent(false);  // networks live in our own NVS list, not the WiFi driver's
  WiFi.mode(WIFI_STA);
  // Modem sleep lets the draw fall below 50 mA between packets, and 5 V boost modules that switch off
  // under a light load then cut or sag their output. Awake, the radio holds the draw around 100 mA.
  WiFi.setSleep(false);
  WiFi.setAutoReconnect(false);  // wifiTick() rescans instead, so it can move to a stronger saved network
  WiFi.onEvent([](WiFiEvent_t, WiFiEventInfo_t info) { disconnectReason = info.wifi_sta_disconnected.reason; },
               ARDUINO_EVENT_WIFI_STA_DISCONNECTED);
  uint8_t mac[6];
  WiFi.macAddress(mac);
  char name[20];
  snprintf(name, sizeof name, "VBT-Tracker-%02X%02X", mac[4], mac[5]);
  apName = name;
  prefs.begin("wifi");
  loadNetworks();
  startScan();

  samples = xQueueCreate(SAMPLE_QUEUE_LEN, sizeof(Sample));
  xTaskCreate(sampleTask, "sample", 2048, nullptr, 2, nullptr);
  stateLock = xSemaphoreCreateMutex();
  xTaskCreate(displayTask, "display", 4096, nullptr, 1, nullptr);
}

void loop() {
  static uint32_t lastSend = 0, lastLog = 0;
  xSemaphoreTake(stateLock, portMAX_DELAY);
  uint32_t now = millis();

  setupButton();
  // Scanning moves the radio off the hotspot's channel, so it waits while a phone is on the setup page.
  if (!configMode || WiFi.softAPgetStationNum() == 0) wifiTick();
  setupTick();

  if (now - lastSend >= SEND_INTERVAL_MS) {
    lastSend = now;
    sendSamples();
  }
  if (now - lastLog >= 1000) {
    lastLog = now;
    Serial.printf("wifi=%s ssid=%s rssi=%.0f ip=%s pos=%.1fmm server=\"%s\" queued=%u heap=%u\n",
                  wifiState == WIFI_UP ? "ok" : "down", netCount ? nets[joining].ssid.c_str() : "-", rssiAvg,
                  WiFi.localIP().toString().c_str(), positionMm(), serverText.c_str(),
                  uxQueueMessagesWaiting(samples), ESP.getFreeHeap());
#ifdef PIN_VBAT_ADC
    Serial.printf("battery=%.2fV (%d%%) %s\n", batteryVolts(), batteryPercent(batteryVolts()), chargeState());
#endif
  }
  xSemaphoreGive(stateLock);
  delay(5);
}
