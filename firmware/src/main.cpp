// Reads the cord encoder at 100 Hz and streams cord position to the server.
// The server does all the rep analysis and replies with text for the OLED.
// WiFi setup: BLE (the app) and a hotspot with a setup page (any phone browser) run together
// in the same setup window, and whichever saves a working list first closes both.
#include <Arduino.h>
#include <vector>
#include <algorithm>
#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <Preferences.h>
#include <Wire.h>
#include <Adafruit_SSD1306.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <NimBLEDevice.h>
#include <soc/soc_caps.h>
#include <esp_system.h>
#if SOC_PCNT_SUPPORTED
#include <ESP32Encoder.h>
#endif
#include "ca_roots.h"
#include "config.h"
#include "secrets.h"

// Same UUIDs as client/src/services/tracker.ts.
#define BLE_SERVICE_UUID "7c1f0001-3a5e-4c8e-9b1d-2f6a8e4d5b10"
#define BLE_CREDS_UUID "7c1f0002-3a5e-4c8e-9b1d-2f6a8e4d5b10"
#define BLE_STATUS_UUID "7c1f0003-3a5e-4c8e-9b1d-2f6a8e4d5b10"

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
bool configMode = false;   // setup is open: BLE and the hotspot are both on
bool bleAutoDone = false;  // setup opened by itself once already, so it won't again this boot
WebServer web(80);
DNSServer dns;
String apName;     // the setup hotspot, "VBT-Tracker-XXXX"
String webResult;  // what the setup page reports: "", "joining", or a reply as sent over BLE
std::vector<String> seenSsids;  // from the last scan, offered on the setup page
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
bool badPassword[MAX_NETWORKS];
std::vector<SavedNetwork> pendingList;  // a list sent from the setup page, applied on the main loop
bool pendingReady = false;  // the network refused the password, so others are tried first
int netCount = 0;

enum WifiState { WIFI_NONE, WIFI_SCAN, WIFI_JOIN, WIFI_UP, WIFI_WAIT, WIFI_BAD_PASSWORD };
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
bool configManual = false;   // setup was opened with the button, so it only closes on timeout or a save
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

// Runs on the BLE task, so the slow WiFi test happens in applyCreds() on the main loop.
class CredsCallbacks : public NimBLECharacteristicCallbacks {
  void onWrite(NimBLECharacteristic *c, NimBLEConnInfo &) override {
    if (bleCredsReady) return;
    bleCreds = c->getValue();
    bleCredsReady = true;
  }
} credsCallbacks;

bool validNetwork(const String &ssid, const String &password) {
  return ssid.length() && ssid.length() <= 32 && (password.isEmpty() || (password.length() >= 8 && password.length() <= 63));
}

String htmlEscape(const String &text) {
  String out;
  for (char c : text) {
    if (c == '&') out += "&amp;";
    else if (c == '<') out += "&lt;";
    else if (c == '>') out += "&gt;";
    else if (c == '"') out += "&quot;";
    else if (c == '\'') out += "&#39;";
    else out += c;
  }
  return out;
}

const char PAGE_HEAD[] PROGMEM =
    "<!doctype html><html><head><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"
    "<title>VBT Tracker WiFi</title><style>body{font-family:system-ui,sans-serif;max-width:440px;margin:auto;"
    "padding:16px;background:#111;color:#eee}input{width:100%;padding:10px;margin:4px 0 8px;box-sizing:border-box;"
    "font-size:16px}fieldset{border:1px solid #444;border-radius:8px;margin:0 0 12px}button{padding:14px;width:100%;"
    "font-size:16px}.muted{color:#aaa}label.r{display:flex;gap:8px;align-items:center}label.r input{width:auto}"
    "</style></head><body><h2>Tracker WiFi</h2>";

// Setup page: the saved list (passwords never shown) plus empty rows up to MAX_NETWORKS.
void handleRoot() {
  String h = FPSTR(PAGE_HEAD);
  h += "<p class=muted>Save up to " + String(MAX_NETWORKS) +
       " networks, such as home and the gym. The tracker joins the strongest one in range. "
       "Saved passwords are not shown: leave a password blank to keep it.</p><form method=post action=/save>"
       "<datalist id=seen>";
  for (const String &name : seenSsids) h += "<option value=\"" + htmlEscape(name) + "\">";
  h += "</datalist>";
  for (int i = 0; i < MAX_NETWORKS; i++) {
    String n = String(i);
    if (i < netCount) {
      String ssid = htmlEscape(nets[i].ssid);
      h += "<fieldset><legend>" + ssid + "</legend><input type=hidden name=s" + n + " value=\"" + ssid +
           "\"><input type=hidden name=k" + n + " value=1><input name=p" + n + " autocapitalize=none autocorrect=off spellcheck=false" +
           " placeholder='Password unchanged' autocomplete=off><label class=r><input type=checkbox name=r" + n +
           " value=1>Remove</label></fieldset>";
    } else {
      h += "<fieldset><legend>Add network</legend><input name=s" + n +
           " list=seen placeholder='WiFi name' autocapitalize=none autocorrect=off><input name=p" + n + " autocapitalize=none autocorrect=off spellcheck=false" +
           " placeholder='Password, blank for an open network' autocomplete=off></fieldset>";
    }
  }
  h += "<button>Save and connect</button></form></body></html>";
  web.send(200, "text/html", h);
}

void sendMessagePage(const String &text, bool poll) {
  String h = FPSTR(PAGE_HEAD);
  h += "<p id=m>" + htmlEscape(text) + "</p>";
  if (poll) {
    h += "<p class=muted>If your phone leaves this hotspot, the tracker has joined your WiFi: check its screen.</p>"
         "<script>setInterval(()=>fetch('/status').then(r=>r.text()).then(t=>{document.getElementById('m').textContent=t})"
         ".catch(()=>{}),1000)</script>";
  }
  h += "<p><a href=/ style=color:#8cf>Back to the list</a></p></body></html>";
  web.send(200, "text/html", h);
}

void handleSave() {
  std::vector<SavedNetwork> list;
  for (int i = 0; i < MAX_NETWORKS; i++) {
    String n = String(i), ssid = web.arg("s" + n), password = web.arg("p" + n);
    if (ssid.isEmpty() || web.hasArg("r" + n)) continue;
    bool dup = false;
    for (auto &x : list) dup |= x.ssid == ssid;
    if (dup) continue;
    if (web.hasArg("k" + n) && password.isEmpty()) {  // a saved network keeps its password
      for (int j = 0; j < netCount; j++)
        if (nets[j].ssid == ssid) password = nets[j].password;
    }
    if (!validNetwork(ssid, password))
      return sendMessagePage("\"" + ssid + "\": the name must be 1 to 32 characters and the password 8 to 63, or blank for an open network.", false);
    list.push_back({ssid, password});
  }
  if (list.empty()) return sendMessagePage("Keep at least one network.", false);
  pendingList = list;
  pendingReady = true;
  webResult = "joining";
  sendMessagePage("Saved. Joining the strongest network...", true);
}

String describeResult(const String &r) {
  if (r == "joining") return "Saved. Joining the strongest network...";
  if (r.startsWith("ok:")) return "Joined " + r.substring(3) + ". Setup is closing, you can leave this page.";
  if (r.startsWith("wrongpw:")) return "Saved, but " + r.substring(8) + " refused the password. Go back and fix it.";
  if (r == "saved") return "Saved. None of these networks is in range right now, the tracker joins one when it is.";
  return r;
}

// Sends every unknown address to the setup page, so phones open it as a captive portal.
void handleCaptive() {
  web.sendHeader("Location", "http://" + WiFi.softAPIP().toString() + "/");
  web.send(302, "text/plain", "");
}

void setupPoll() {
  if (!configMode) return;
  dns.processNextRequest();
  web.handleClient();
}

// manual: opened with the button, so it gets CONFIG_TIMEOUT_MS. Otherwise it closes when
// the setup window after boot ends.
void startConfig(bool manual) {
  tls.stop();  // BLE needs the memory TLS holds, uploads pause until setup ends
  NimBLEDevice::init("VBT Tracker");
  NimBLEDevice::setMTU(517);  // the whole network list fits in one write
  NimBLEDevice::setSecurityAuth(false, false, true);  // encrypted link, so the password can't be sniffed
  NimBLEService *service = NimBLEDevice::createServer()->createService(BLE_SERVICE_UUID);
  service->createCharacteristic(BLE_CREDS_UUID, NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_ENC, 512)
      ->setCallbacks(&credsCallbacks);
  bleStatus = service->createCharacteristic(BLE_STATUS_UUID, NIMBLE_PROPERTY::NOTIFY);
  NimBLEDevice::getAdvertising()->addServiceUUID(BLE_SERVICE_UUID);
  NimBLEDevice::getAdvertising()->start();

  // Open hotspot: what it lets anyone in range do is the same as BLE, and saved passwords are never shown.
  WiFi.mode(WIFI_AP_STA);
  WiFi.softAP(apName.c_str());
  dns.start(53, "*", WiFi.softAPIP());
  web.on("/", HTTP_GET, handleRoot);
  web.on("/save", HTTP_POST, handleSave);
  web.on("/status", HTTP_GET, [] { web.send(200, "text/plain", describeResult(webResult)); });
  web.onNotFound(handleCaptive);
  web.begin();
  webResult = "";

  configMode = true;
  configManual = manual;
  configEnd = manual ? millis() + CONFIG_TIMEOUT_MS : BLE_WINDOW_MS;
  drawDisplay();
  Serial.printf("setup on, BLE and hotspot %s (%s)\n", apName.c_str(), manual ? "button" : "no or weak WiFi");
}

void stopConfig() {
  web.stop();
  dns.stop();
  WiFi.softAPdisconnect(true);
  WiFi.mode(WIFI_STA);
  NimBLEDevice::deinit(true);
  WiFi.setSleep(false);  // BLE needed modem sleep on, see setup()
  bleStatus = nullptr;
  bleCredsReady = false;
  pendingReady = false;
  configMode = false;
  bleAutoDone = true;
  Serial.println("setup off");
}

void notifyStatus(const String &text) {
  if (!bleStatus) return;
  bleStatus->setValue(text.c_str());
  bleStatus->notify();
}

// Setup that opened by itself closes again once WiFi has been good for 5 s, unless a phone is
// using it right now (connected over BLE or to the hotspot).
bool setupNoLongerNeeded() {
  if (configManual || wifiState != WIFI_UP || !goodSince || millis() - goodSince < 5000) return false;
  NimBLEServer *server = NimBLEDevice::getServer();
  if (server && server->getConnectedCount()) return false;
  return WiFi.softAPgetStationNum() == 0;
}

// Setup opens by itself only in the first 2 minutes after boot, and only when there is no
// WiFi to join or the joined one is weak.
bool bleWanted() {
  uint32_t now = millis();
  if (bleAutoDone || now >= BLE_WINDOW_MS) return false;
  if (!netCount) return true;
  if (!triedOnce) return false;  // give the saved networks a first try
  if (wifiState == WIFI_UP) return now - stateAt > 3000 && rssiAvg < WEAK_RSSI_DBM;  // a few readings first
  return wifiState == WIFI_WAIT || wifiState == WIFI_BAD_PASSWORD;
}

// Saves a new list (from BLE or the setup page) and joins the strongest. Replies, to both:
// "ok:<ssid>" joined, "wrongpw:<ssid>" that network refused the password,
// "saved" none in range right now. On "ok" setup closes, so BLE and the hotspot go off.
void applyList(const std::vector<SavedNetwork> &list) {
  netCount = list.size();
  for (int i = 0; i < netCount; i++) nets[i] = list[i];
  for (int i = 0; i < MAX_NETWORKS; i++) badPassword[i] = false;
  saveNetworks();
  Serial.printf("saved %d networks\n", netCount);

  // Try them now, keeping the screen, the BLE link and the setup page alive while it runs.
  startScan();
  uint32_t start = millis();
  while (millis() - start < WIFI_JOIN_MS + 10000) {
    wifiTick();
    if (wifiState == WIFI_UP || wifiState == WIFI_WAIT || wifiState == WIFI_BAD_PASSWORD) break;
    setupPoll();
    drawDisplay();
    delay(20);
  }
  String reply = wifiState == WIFI_UP             ? "ok:" + nets[joining].ssid
                 : wifiState == WIFI_BAD_PASSWORD ? "wrongpw:" + nets[joining].ssid
                                                  : String("saved");
  notifyStatus(reply);
  webResult = reply;
  if (wifiState == WIFI_UP) {
    for (int i = 0; i < 150; i++) {  // 3 s: the notification goes out and the page can read the result
      setupPoll();
      delay(20);
    }
    stopConfig();
  }
}

// bleCreds is the full network list: "ssid\0password\0ssid\0password...", up to MAX_NETWORKS.
// The list replaces the saved one. "bad" means it was malformed.
void applyCreds() {
  std::vector<std::string> fields;
  size_t from = 0;
  for (;;) {
    size_t sep = bleCreds.find('\0', from);
    fields.push_back(bleCreds.substr(from, sep == std::string::npos ? std::string::npos : sep - from));
    if (sep == std::string::npos) break;
    from = sep + 1;
  }
  bleCredsReady = false;
  std::vector<SavedNetwork> list;
  bool valid = fields.size() % 2 == 0 && fields.size() / 2 >= 1 && fields.size() / 2 <= MAX_NETWORKS;
  for (size_t i = 0; valid && i < fields.size(); i += 2) {
    list.push_back({fields[i].c_str(), fields[i + 1].c_str()});
    valid = validNetwork(list.back().ssid, list.back().password) && list.back().ssid.length() == fields[i].size();
  }
  if (!valid) return notifyStatus("bad");
  applyList(list);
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

  if (configToggle) {
    configToggle = false;
    if (configMode) stopConfig();
    else startConfig(true);
  }
  // Scanning moves the radio off the hotspot's channel, so it waits while a phone is on the setup page.
  if (!configMode || WiFi.softAPgetStationNum() == 0) wifiTick();
  if (!configMode && bleWanted()) startConfig(false);
  setupPoll();
  if (configMode && bleCredsReady) applyCreds();
  else if (configMode && pendingReady) {
    pendingReady = false;
    applyList(pendingList);
  }
  else if (configMode && (int32_t)(millis() - configEnd) >= 0) stopConfig();
  else if (configMode && setupNoLongerNeeded()) stopConfig();  // millis(), not now: configEnd can be later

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
