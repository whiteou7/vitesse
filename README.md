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

To change WiFi without reflashing, press the BOOT button until the OLED shows
`BLE config`, then send the network from Settings in the app. The tracker saves it only once
it connects. Config mode turns off by itself after 5 minutes, or when you press the button again.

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
