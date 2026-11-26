# Bar Velocity Tracker

A cord wrapped on an encoder spool is clipped to the bar. The ESP32 streams cord
position to a Python server, which finds each rep and its velocity. The Vue web
app records the set on your phone and renders the video with velocity on the side.

```
firmware/   ESP32 (PlatformIO): encoder -> WiFi -> server, OLED status
server/     Flask: receives samples, finds reps, renders video (needs ffmpeg on PATH)
web/        Vue + Vite: camera, record, rep table, render
mobile/     React Native (Expo) Android app: record, history, trends
```

## Wiring

| Part | ESP32 pin |
|------|-----------|
| Encoder A phase | D13 |
| Encoder B phase | D14 |
| Encoder VCC | 5 V (VIN or the battery board's 5 V; the E38S6G5 needs 5-24 V, not 3V3) |
| Encoder GND / 0V | GND |
| OLED SDA / SCL | D21 / D22 |
| OLED VCC / GND | 3V3 / GND |

Encoder wire colours vary by seller (red/black/green/white or brown/blue/black/white
for VCC/GND/A/B), so check the tag on your encoder's cable.

The encoder outputs are open collector, so they are pulled up to 3.3 V by the ESP32
(if counts get missed at speed, add 4.7k resistors from D13 and D14 to 3V3). Never pull them up to 5 V.

## Firmware

1. Install the CP210x USB driver so the board shows up as a COM port.
2. Copy `firmware/include/secrets.example.h` to `secrets.h` and fill in the first WiFi network and the server's https address.
3. `cd firmware && pio run -t upload && pio device monitor`
4. Calibrate: pull exactly 1 m of cord and check `pos` in the serial monitor. Adjust
   `SPOOL_DIAMETER_MM` (and `ENCODER_PPR` / `ENCODER_DIRECTION`) in `include/config.h`.

WiFi is set from Settings in the app, without reflashing. The app keeps a list of up to 5
networks and sends the whole list over BLE; the tracker saves it in NVS and joins the strongest
saved network in range (it rescans and can move to another saved network when the link drops).

Setup (BLE for the app, plus an open hotspot `VBT-Tracker-XXXX` with a setup page for phones
without the app, such as iPhones) turns on by itself only during the first 2 minutes after boot,
and only when the tracker has no saved WiFi, can't join any, or the signal is weak (below -75 dBm,
`WEAK_RSSI_DBM` in `include/config.h`). Otherwise it stays off. Pressing the BOOT button opens setup
for 2 minutes at any time, and pressing it again closes it. Uploads pause while setup is on.

Joining the hotspot opens the setup page as a captive portal (or browse to `http://192.168.4.1`).
It edits the same saved list as the app; saved passwords are never shown, a blank one is kept.
Whichever of BLE or the page saves a list that joins first closes both.

ESP32-C3 boards: `pio run -e esp32c3 -t upload`. The C3 has no pulse counter, so the encoder is
decoded in a GPIO interrupt; pins are under `VBT_C3` in `include/config.h`.

The OLED top line shows the network name, signal in dBm and bars (the IP for 10 s after joining).
Below that: `Searching WiFi`, `Joining <ssid>`, `Wrong password`, `No saved WiFi`,
`Connecting to server`, `Setup` with the time left and hotspot name, or the server's text once it answers.

## Server

```
cd server
python -m pip install -r requirements.txt
python test_analysis.py
python app.py
```

## Web

```
cd web
npm install
npm run dev
```

Open the `https://<pc-ip>:5173` address Vite prints on your phone and accept the
self-signed certificate warning (phones only allow the camera over https).
Allow port 5002 and 5173 through Windows Firewall if the phone or ESP32 can't connect.

## Mobile

Android app (Expo, React Native) in `mobile/`. It talks to the same server, set the
server URL in its Settings.

Needs Node, JDK 17+ and the Android SDK with `ANDROID_HOME` set.

```
cd mobile
npm install
npx expo prebuild --platform android
cd android
./gradlew assembleRelease
adb install -r app/build/outputs/apk/release/app-release.apk
```

The first build takes about 10 minutes and puts native build files in `vbt-cxx` at the
drive root, because ninja fails on Windows paths over 260 characters (see
`mobile/plugins/short-cxx.js`). The APK has the debug signature, which is fine for sideloading.

`npm test` in `mobile/` runs the metrics tests.
