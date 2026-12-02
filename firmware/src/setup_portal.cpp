// WiFi setup: BLE (the app) and a hotspot with a setup page (any phone browser) run together
// in the same setup window, and whichever saves a working list first closes both.
#include <Arduino.h>
#include <vector>
#include <WiFi.h>
#include <WebServer.h>
#include <DNSServer.h>
#include <NimBLEDevice.h>
#include "config.h"
#include "tracker.h"

// Same UUIDs as client/src/services/tracker.ts.
#define BLE_SERVICE_UUID "7c1f0001-3a5e-4c8e-9b1d-2f6a8e4d5b10"
#define BLE_CREDS_UUID "7c1f0002-3a5e-4c8e-9b1d-2f6a8e4d5b10"
#define BLE_STATUS_UUID "7c1f0003-3a5e-4c8e-9b1d-2f6a8e4d5b10"

bool configMode = false;   // setup is open: BLE and the hotspot are both on
bool bleAutoDone = false;  // setup opened by itself once already, so it won't again this boot
bool configManual = false;   // setup was opened with the button, so it only closes on timeout or a save
uint32_t configEnd = 0;
volatile bool configToggle = false;
WebServer web(80);
DNSServer dns;
String apName;     // the setup hotspot, "VBT-Tracker-XXXX"
String webResult;  // what the setup page reports: "", "joining", or a reply as sent over BLE
std::vector<SavedNetwork> pendingList;  // a list sent from the setup page, applied on the main loop
bool pendingReady = false;
NimBLECharacteristic *bleStatus = nullptr;
std::string bleCreds;
volatile bool bleCredsReady = false;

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

// The button opens setup for CONFIG_TIMEOUT_MS, or closes it.
void setupButton() {
  if (!configToggle) return;
  configToggle = false;
  if (configMode) stopConfig();
  else startConfig(true);
}

// Opens setup when it is wanted, serves it, applies a saved list, and closes it when done.
void setupTick() {
  if (!configMode && bleWanted()) startConfig(false);
  setupPoll();
  if (configMode && bleCredsReady) applyCreds();
  else if (configMode && pendingReady) {
    pendingReady = false;
    applyList(pendingList);
  }
  else if (configMode && (int32_t)(millis() - configEnd) >= 0) stopConfig();
  else if (configMode && setupNoLongerNeeded()) stopConfig();  // millis(), not now: configEnd can be later
}
