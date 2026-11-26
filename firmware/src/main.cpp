// Reads the cord encoder at 100 Hz and streams cord position to the server.
// The server does all the rep analysis and replies with text for the OLED.
#include <Arduino.h>
#include <vector>
#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <Preferences.h>
#include <Wire.h>
#include <Adafruit_SSD1306.h>
#include <ESP32Encoder.h>
#include <NimBLEDevice.h>
#include "ca_roots.h"
#include "config.h"
#include "secrets.h"

// Same UUIDs as mobile/src/lib/tracker.ts.
#define BLE_SERVICE_UUID "7c1f0001-3a5e-4c8e-9b1d-2f6a8e4d5b10"
#define BLE_CREDS_UUID "7c1f0002-3a5e-4c8e-9b1d-2f6a8e4d5b10"
#define BLE_STATUS_UUID "7c1f0003-3a5e-4c8e-9b1d-2f6a8e4d5b10"

struct Sample {
  uint32_t ms;
  float mm;
};

ESP32Encoder encoder;
Adafruit_SSD1306 display(128, 64, &Wire, -1);
bool displayOk = false;
QueueHandle_t samples;
String serverText;   // the server's last reply, shown big once it answers
String serverError;  // set when the server answers with an error code
bool serverOk = false;
String pendingBody;
Preferences prefs;
bool configMode = false;
bool bleAutoDone = false;  // BLE opened by itself once already, so it won't again this boot
uint32_t configEnd = 0;
NimBLECharacteristic *bleStatus = nullptr;
std::string bleCreds;
volatile bool bleCredsReady = false;
volatile bool configToggle = false;
// Kept between POSTs: a TLS handshake takes too long to repeat 5 times a second.
WiFiClientSecure tls;
HTTPClient http;

// Saved WiFi networks, in NVS (namespace "wifi": n, s0..s4, p0..p4).
struct SavedNetwork {
  String ssid, password;
};
SavedNetwork nets[MAX_NETWORKS];
bool badPassword[MAX_NETWORKS];  // the network refused the password, so others are tried first
int netCount = 0;

enum WifiState { WIFI_NONE, WIFI_SCAN, WIFI_JOIN, WIFI_UP, WIFI_WAIT, WIFI_BAD_PASSWORD };
WifiState wifiState = WIFI_NONE;
int joining = 0;       // index into nets of the network being joined or joined
int blindNext = 0;     // round robin for networks the scan didn't see (hidden SSIDs)
uint32_t stateAt = 0;  // when wifiState last changed
bool triedOnce = false;  // the first join attempt has finished, so BLE can decide whether to open
volatile uint8_t disconnectReason = 0;
float rssiAvg = -100;

float positionMm() {
  return encoder.getCount() * MM_PER_COUNT * ENCODER_DIRECTION;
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
  if (!netCount) return setWifiState(WIFI_NONE);
  WiFi.disconnect();
  WiFi.scanNetworks(true);
  setWifiState(WIFI_SCAN);
}

void join(int i, int32_t channel, const uint8_t *bssid) {
  joining = i;
  disconnectReason = 0;
  WiFi.begin(nets[i].ssid.c_str(), nets[i].password.c_str(), channel, bssid);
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
      WiFi.scanDelete();
      if (net >= 0) join(net, channel, bssid);
      else join(blindNext++ % netCount, 0, nullptr);  // maybe hidden, a miss fails in a few seconds
      break;
    }
    case WIFI_JOIN:
      if (WiFi.status() == WL_CONNECTED) {
        badPassword[joining] = false;
        rssiAvg = WiFi.RSSI();
        triedOnce = true;
        setWifiState(WIFI_UP);
        Serial.printf("joined %s %d dBm\n", nets[joining].ssid.c_str(), WiFi.RSSI());
      } else if (disconnectReason || now - stateAt >= WIFI_JOIN_MS) {
        bool wrong = isWrongPassword(disconnectReason);
        Serial.printf("join %s failed, reason %u\n", nets[joining].ssid.c_str(), disconnectReason);
        WiFi.disconnect();
        badPassword[joining] = wrong;
        triedOnce = true;
        setWifiState(wrong ? WIFI_BAD_PASSWORD : WIFI_WAIT);
      }
      break;
    case WIFI_UP:
      if (WiFi.status() != WL_CONNECTED) startScan();  // rescan: another saved network may be stronger now
      else rssiAvg += (WiFi.RSSI() - rssiAvg) * 0.1f;
      break;
    case WIFI_WAIT:
    case WIFI_BAD_PASSWORD:
      if (now - stateAt >= WIFI_RETRY_MS) startScan();
      break;
  }
}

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
    pendingBody = body + "]}";
  }

  tls.setCACert(CA_ROOTS);
  tls.setHandshakeTimeout(5);
  http.setReuse(true);
  http.begin(tls, SERVER_URL "/api/samples");
  http.setConnectTimeout(5000);
  http.setTimeout(5000);
  http.addHeader("Content-Type", "application/json");
  int code = http.POST(pendingBody);
  if (code > 0) pendingBody = "";  // negative codes mean it never reached the server
  serverOk = code == 200;
  if (serverOk) serverText = http.getString();
  serverError = code > 0 && !serverOk ? "Server\nerror " + String(code) : "";
  http.end();
}

#ifdef PIN_VBAT_ADC
// Battery voltage from the divider on the PCB, averaged over 8 reads.
float batteryVolts() {
  uint32_t mv = 0;
  for (int i = 0; i < 8; i++) mv += analogReadMilliVolts(PIN_VBAT_ADC);
  return mv / 8 * 2 / 1000.0f;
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
    snprintf(buf, sizeof buf, "BLE setup\n%lu:%02lu\nOpen the app", left / 60, left % 60);
    return buf;
  }
  switch (wifiState) {
    case WIFI_NONE: return "No saved\nWiFi\nSet up in app";
    case WIFI_SCAN:
    case WIFI_WAIT: return "Searching\nWiFi";
    case WIFI_JOIN: return "Joining\n" + nets[joining].ssid;
    case WIFI_BAD_PASSWORD: return "Wrong\npassword\n" + nets[joining].ssid;
    case WIFI_UP: break;
  }
  if (!serverOk) return serverError.isEmpty() ? "Connecting\nto server" : serverError;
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

// Runs on the BLE task, so the slow WiFi test happens in applyCreds() on the main loop.
class CredsCallbacks : public NimBLECharacteristicCallbacks {
  void onWrite(NimBLECharacteristic *c, NimBLEConnInfo &) override {
    if (bleCredsReady) return;
    bleCreds = c->getValue();
    bleCredsReady = true;
  }
} credsCallbacks;

// manual: opened with the button, so it gets CONFIG_TIMEOUT_MS. Otherwise it closes when
// the BLE window after boot ends.
void startConfig(bool manual) {
  tls.stop();  // BLE needs the memory TLS holds, uploads pause until config ends
  NimBLEDevice::init("VBT Tracker");
  NimBLEDevice::setMTU(517);  // the whole network list fits in one write
  NimBLEDevice::setSecurityAuth(false, false, true);  // encrypted link, so the password can't be sniffed
  NimBLEService *service = NimBLEDevice::createServer()->createService(BLE_SERVICE_UUID);
  service->createCharacteristic(BLE_CREDS_UUID, NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_ENC, 512)
      ->setCallbacks(&credsCallbacks);
  bleStatus = service->createCharacteristic(BLE_STATUS_UUID, NIMBLE_PROPERTY::NOTIFY);
  service->start();
  NimBLEDevice::getAdvertising()->addServiceUUID(BLE_SERVICE_UUID);
  NimBLEDevice::getAdvertising()->start();
  configMode = true;
  configEnd = manual ? millis() + CONFIG_TIMEOUT_MS : BLE_WINDOW_MS;
  drawDisplay();
  Serial.printf("BLE config on (%s)\n", manual ? "button" : "no or weak WiFi");
}

void stopConfig() {
  NimBLEDevice::deinit(true);
  bleStatus = nullptr;
  bleCredsReady = false;
  configMode = false;
  bleAutoDone = true;
  Serial.println("BLE config off");
}

void notifyStatus(const String &text) {
  bleStatus->setValue(text.c_str());
  bleStatus->notify();
}

// BLE opens by itself only in the first 2 minutes after boot, and only when there is no
// WiFi to join or the joined one is weak.
bool bleWanted() {
  uint32_t now = millis();
  if (bleAutoDone || now >= BLE_WINDOW_MS) return false;
  if (!netCount) return true;
  if (!triedOnce) return false;  // give the saved networks a first try
  if (wifiState == WIFI_UP) return now - stateAt > 3000 && rssiAvg < WEAK_RSSI_DBM;  // a few readings first
  return wifiState == WIFI_WAIT || wifiState == WIFI_BAD_PASSWORD;
}

// bleCreds is the full network list: "ssid\0password\0ssid\0password...", up to MAX_NETWORKS.
// The list replaces the saved one, then the tracker joins the strongest and reports:
// "ok:<ssid>" joined, "wrongpw:<ssid>" that network refused the password,
// "saved" none in range right now, "bad" the list was malformed.
void applyCreds() {
  std::vector<std::string> fields;
  size_t from = 0;
  for (;;) {
    size_t sep = bleCreds.find('\0', from);
    fields.push_back(bleCreds.substr(from, sep == std::string::npos ? std::string::npos : sep - from));
    if (sep == std::string::npos) break;
    from = sep + 1;
  }
  bool valid = fields.size() % 2 == 0 && fields.size() / 2 >= 1 && fields.size() / 2 <= MAX_NETWORKS;
  for (size_t i = 0; valid && i < fields.size(); i += 2) {
    const std::string &ssid = fields[i], &password = fields[i + 1];
    valid = !ssid.empty() && ssid.size() <= 32 && (password.empty() || (password.size() >= 8 && password.size() <= 63));
  }
  bleCredsReady = false;
  if (!valid) return notifyStatus("bad");

  netCount = fields.size() / 2;
  for (int i = 0; i < netCount; i++) nets[i] = {fields[2 * i].c_str(), fields[2 * i + 1].c_str()};
  for (int i = 0; i < MAX_NETWORKS; i++) badPassword[i] = false;
  saveNetworks();
  Serial.printf("saved %d networks\n", netCount);

  // Try them now, keeping the screen and the BLE link alive while it runs.
  startScan();
  uint32_t start = millis();
  while (millis() - start < WIFI_JOIN_MS + 10000) {
    wifiTick();
    if (wifiState == WIFI_UP || wifiState == WIFI_WAIT || wifiState == WIFI_BAD_PASSWORD) break;
    drawDisplay();
    delay(20);
  }
  if (wifiState == WIFI_UP) {
    notifyStatus("ok:" + nets[joining].ssid);
    delay(500);  // let the notification go out
    stopConfig();
  } else if (wifiState == WIFI_BAD_PASSWORD) {
    notifyStatus("wrongpw:" + nets[joining].ssid);
  } else {
    notifyStatus("saved");
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_CONFIG_BUTTON, INPUT_PULLUP);
#ifdef PIN_VBAT_ADC
  pinMode(PIN_CHRG, INPUT_PULLUP);
  pinMode(PIN_STDBY, INPUT_PULLUP);
#endif

  // E38S6G5 outputs are NPN open collector, so they need pull-ups (add external
  // 4.7k to 3V3 if the weak internal ones miss counts at speed).
  ESP32Encoder::useInternalWeakPullResistors = puType::up;
  encoder.attachFullQuad(PIN_ENC_A, PIN_ENC_B);
  encoder.clearCount();

  Wire.begin(PIN_SDA, PIN_SCL);
  displayOk = display.begin(SSD1306_SWITCHCAPVCC, OLED_ADDRESS);
  if (displayOk) display.setTextColor(SSD1306_WHITE);
  else Serial.println("OLED not found, continuing without it");

  WiFi.persistent(false);  // networks live in our own NVS list, not the WiFi driver's
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(false);  // wifiTick() rescans instead, so it can move to a stronger saved network
  WiFi.onEvent([](WiFiEvent_t, WiFiEventInfo_t info) { disconnectReason = info.wifi_sta_disconnected.reason; },
               ARDUINO_EVENT_WIFI_STA_DISCONNECTED);
  prefs.begin("wifi");
  loadNetworks();
  startScan();

  samples = xQueueCreate(SAMPLE_QUEUE_LEN, sizeof(Sample));
  xTaskCreate(sampleTask, "sample", 2048, nullptr, 2, nullptr);
}

void loop() {
  static uint32_t lastSend = 0, lastLog = 0;
  uint32_t now = millis();

  if (configToggle) {
    configToggle = false;
    if (configMode) stopConfig();
    else startConfig(true);
  }
  wifiTick();
  if (!configMode && bleWanted()) startConfig(false);
  if (configMode && bleCredsReady) applyCreds();
  else if (configMode && (int32_t)(millis() - configEnd) >= 0) stopConfig();  // millis(), not now: configEnd can be later

  if (now - lastSend >= SEND_INTERVAL_MS) {
    lastSend = now;
    sendSamples();
    drawDisplay();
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
  delay(5);
}
