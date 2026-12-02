#pragma once

#ifdef VBT_PCB
// Custom board (hardware/pcb, v2): ESP32-S3-WROOM-1-N16R8, native USB on IO19/IO20.
#define PIN_ENC_A 11
#define PIN_ENC_B 12
#define PIN_SDA 9
#define PIN_SCL 10
#define PIN_CONFIG_BUTTON 0  // config / BOOT button on J6, active low
#define PIN_VBAT_ADC 1       // battery voltage / 2 (board v2: R16/R17 divider on IO1)
#define PIN_CHRG 41          // TP4056 CHRG, low while charging
#define PIN_STDBY 2          // TP4056 STDBY, low when charged; both high without USB
#elif defined(VBT_C3)
// ESP32-C3 SuperMini / DevKitM. No pulse counter on the C3, so the encoder is decoded in an interrupt.
// Pins avoid the C3 strapping pins (2, 8, 9) and USB (18, 19).
#define PIN_ENC_A 3
#define PIN_ENC_B 4
#define PIN_SDA 5
#define PIN_SCL 6
#define PIN_CONFIG_BUTTON 9  // onboard BOOT button, active low
#elif defined(VBT_CARRIER)
// DevKit V1 on the bare carrier board (hardware/pcb_carrier). OLED moved to D18/D19 so its
// pins (GND VCC SCK SDA) sit straight below the DevKit; encoder stays on D13/D14.
#define PIN_ENC_A 13
#define PIN_ENC_B 14
#define PIN_SDA 19
#define PIN_SCL 18
#define PIN_CONFIG_BUTTON 0  // onboard BOOT button, active low
#else
// DevKit V1, hand-wired
#define PIN_ENC_A 13
#define PIN_ENC_B 14  // not D12: it's a boot strapping pin
#define PIN_SDA 21
#define PIN_SCL 22
#define PIN_CONFIG_BUTTON 0  // onboard BOOT button, active low
#endif

#define CONFIG_HOLD_MS 50         // button debounce: a press enters or leaves BLE config
#define CONFIG_TIMEOUT_MS 120000  // setup opened with the button turns itself off after 2 minutes

// Setup (BLE for the app plus the "VBT-Tracker-XXXX" hotspot with a setup page) opens by itself
// only during the first 2 minutes after boot, and only when the tracker has no saved WiFi, can't
// join any of them, or the signal is weak. Otherwise it stays off, so it never costs memory or
// uploads during a session. Whichever of BLE or the page saves a working list first closes both.
#define BLE_WINDOW_MS 120000
// Below -75 dBm the link is weak: uploads start to stall and drop. That is also 1 bar on the screen.
#define WEAK_RSSI_DBM -75

#define MAX_NETWORKS 5        // WiFi networks kept in NVS, the tracker joins the strongest in range
#define WIFI_JOIN_MS 15000    // time one network gets to connect
#define WIFI_RETRY_MS 10000   // wait before scanning again when no saved network could be joined
#define IP_SHOW_MS 0      // the IP shows on the top line for this long after joining

// Encoder and spool. Check the PPR printed on your encoder (E38S6G5-600B -> 600).
#define ENCODER_PPR 600
// Effective diameter = spool + cord thickness. Calibrate: pull exactly 1 m of cord,
// read "pos" on the serial monitor, then scale this value by 1000 / pos.
// spool_v5 has a 28 mm drum. 28.9 is measured: 3 pulls of 9-22 cm fit reading * 1.031 + 4.5 mm.
#define SPOOL_DIAMETER_MM 28.9
// Flip to -1 if "pos" goes down when you pull the cord out.
#define ENCODER_DIRECTION 1
// Full quadrature decoding gives 4 counts per pulse.
#define MM_PER_COUNT (PI * SPOOL_DIAMETER_MM / (ENCODER_PPR * 4.0))

#define SAMPLE_INTERVAL_MS 10  // 100 Hz
#define SEND_INTERVAL_MS 200
#define STATUS_INTERVAL_MS 5000  // tracker health rides along with the samples this often
#define MAX_BATCH 300          // samples per POST: 3 s of data, so a backlog clears even at 1 POST per second
#define SAMPLE_QUEUE_LEN 3000  // 30 s of samples kept through a WiFi dropout

#define OLED_ADDRESS 0x3C  // 128x64 SSD1306
