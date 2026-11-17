// Reads the cord encoder at 100 Hz and streams cord position to the server.
// The server does all the rep analysis and replies with text for the OLED.
#include <Arduino.h>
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
String serverText = "no server";
String pendingBody;
Preferences prefs;
String wifiSsid, wifiPassword;  // saved in NVS, secrets.h is the first-boot default
bool configMode = false;
uint32_t configStart = 0;
NimBLECharacteristic *bleStatus = nullptr;
std::string bleCreds;
volatile bool bleCredsReady = false;
volatile bool configToggle = false;
// Kept between POSTs: a TLS handshake takes too long to repeat 5 times a second.
WiFiClientSecure tls;
HTTPClient http;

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
  serverText = code == 200 ? http.getString() : "server err " + String(code);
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

void drawDisplay() {
  if (!displayOk) return;
  display.clearDisplay();
  display.setTextSize(1);
  display.setCursor(0, 0);
  if (configMode) display.println("BLE config");
  else display.println(WiFi.status() == WL_CONNECTED ? WiFi.localIP().toString() : "wifi...");
#ifdef PIN_VBAT_ADC
  display.printf("pos %.0f mm  bat %d%%\n%s\n", positionMm(), batteryPercent(batteryVolts()), chargeState());
#else
  display.printf("pos %.0f mm\n\n", positionMm());
#endif
  display.setTextSize(2);
  display.println(serverText);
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

void startConfig() {
  tls.stop();  // BLE needs the memory TLS holds, uploads pause until config ends
  NimBLEDevice::init("VBT Tracker");
  NimBLEDevice::setSecurityAuth(false, false, true);  // encrypted link, so the password can't be sniffed
  NimBLEService *service = NimBLEDevice::createServer()->createService(BLE_SERVICE_UUID);
  service->createCharacteristic(BLE_CREDS_UUID, NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_ENC)
      ->setCallbacks(&credsCallbacks);
  bleStatus = service->createCharacteristic(BLE_STATUS_UUID, NIMBLE_PROPERTY::NOTIFY);
  service->start();
  NimBLEDevice::getAdvertising()->addServiceUUID(BLE_SERVICE_UUID);
  NimBLEDevice::getAdvertising()->start();
  configMode = true;
  configStart = millis();
  drawDisplay();
  Serial.println("BLE config on");
}

void stopConfig() {
  NimBLEDevice::deinit(true);
  bleStatus = nullptr;
  bleCredsReady = false;
  configMode = false;
  Serial.println("BLE config off");
}

void notifyStatus(const char *text) {
  bleStatus->setValue(text);
  bleStatus->notify();
}

// bleCreds is "ssid\0password". New credentials are saved only once they connect.
void applyCreds() {
  size_t sep = bleCreds.find('\0');
  std::string ssid = bleCreds.substr(0, sep);
  std::string password = sep == std::string::npos ? "" : bleCreds.substr(sep + 1);
  bool valid = sep != std::string::npos && !ssid.empty() && ssid.size() <= 32 &&
               (password.empty() || (password.size() >= 8 && password.size() <= 63));
  if (!valid) {
    notifyStatus("bad");
    bleCredsReady = false;
    return;
  }

  WiFi.disconnect();
  for (int i = 0; i < 100 && WiFi.status() == WL_CONNECTED; i++) delay(10);  // or the old link counts as success
  WiFi.begin(ssid.c_str(), password.c_str());
  if (WiFi.waitForConnectResult(WIFI_TEST_MS) == WL_CONNECTED) {
    wifiSsid = ssid.c_str();
    wifiPassword = password.c_str();
    prefs.putString("ssid", wifiSsid);
    prefs.putString("password", wifiPassword);
    notifyStatus("ok");
    delay(500);  // let the notification go out
    stopConfig();
  } else {
    notifyStatus("fail");
    WiFi.begin(wifiSsid.c_str(), wifiPassword.c_str());
    bleCredsReady = false;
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

  WiFi.mode(WIFI_STA);
  prefs.begin("wifi");
  wifiSsid = prefs.getString("ssid", WIFI_SSID);
  wifiPassword = prefs.getString("password", WIFI_PASSWORD);
  WiFi.begin(wifiSsid.c_str(), wifiPassword.c_str());  // reconnects automatically if dropped

  samples = xQueueCreate(SAMPLE_QUEUE_LEN, sizeof(Sample));
  xTaskCreate(sampleTask, "sample", 2048, nullptr, 2, nullptr);
}

void loop() {
  static uint32_t lastSend = 0, lastLog = 0;
  uint32_t now = millis();

  if (configToggle) {
    configToggle = false;
    if (configMode) stopConfig();
    else startConfig();
  }
  if (configMode && bleCredsReady) applyCreds();
  else if (configMode && millis() - configStart >= CONFIG_TIMEOUT_MS) stopConfig();  // not now: configStart can be later

  if (now - lastSend >= SEND_INTERVAL_MS) {
    lastSend = now;
    sendSamples();
    drawDisplay();
  }
  if (now - lastLog >= 1000) {
    lastLog = now;
    Serial.printf("wifi=%s ip=%s pos=%.1fmm server=\"%s\" queued=%u heap=%u\n",
                  WiFi.status() == WL_CONNECTED ? "ok" : "down",
                  WiFi.localIP().toString().c_str(), positionMm(), serverText.c_str(),
                  uxQueueMessagesWaiting(samples), ESP.getFreeHeap());
#ifdef PIN_VBAT_ADC
    Serial.printf("battery=%.2fV (%d%%) %s\n", batteryVolts(), batteryPercent(batteryVolts()), chargeState());
#endif
  }
  delay(5);
}
