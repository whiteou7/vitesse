// What main.cpp (sampling, WiFi, uploads, OLED) and setup_portal.cpp (BLE and the setup hotspot) share.
#pragma once
#include <Arduino.h>
#include <vector>
#include <WiFiClientSecure.h>
#include "config.h"

struct SavedNetwork {
  String ssid, password;
};
enum WifiState { WIFI_NONE, WIFI_SCAN, WIFI_JOIN, WIFI_UP, WIFI_WAIT, WIFI_BAD_PASSWORD };

// main.cpp
extern SavedNetwork nets[MAX_NETWORKS];
extern bool badPassword[MAX_NETWORKS];
extern int netCount, joining;
extern WifiState wifiState;
extern uint32_t stateAt, goodSince;
extern float rssiAvg;
extern bool triedOnce;
extern std::vector<String> seenSsids;
extern WiFiClientSecure tls;
void saveNetworks();
void startScan();
void wifiTick();
void drawDisplay();

// setup_portal.cpp
extern bool configMode;
extern uint32_t configEnd;
extern volatile bool configToggle;
extern String apName;
void setupButton();
void setupTick();
