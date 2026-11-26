# Bar Velocity Tracker

A cord wrapped on an encoder spool is clipped to the bar. The ESP32 streams cord
position to a Python server, which finds each rep and its velocity. The app records
the set on your phone and renders the video with velocity on the side. Android uses the
native app; iPhone (or any browser) uses the same app as a web app served by the server.

```
firmware/   ESP32 (PlatformIO): encoder -> WiFi -> server, OLED status
server/     Flask: receives samples, finds reps, renders video (needs ffmpeg on PATH)
client/     React Native (Expo) app: Android build, and the web build the server serves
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

Runs in Docker (needs Docker Desktop and [just](https://github.com/casey/just)):

```
just start      # docker compose up -d --build, on port 5002
just logs       # follow the log
just stop
just test       # server tests inside the image
```

Sessions are in SQLite at `server/data/vbt.db`; each set's videos stay as files in
`server/data/<set id>/`, and the database keeps their paths. `server/data` is mounted into the
container, so it survives rebuilds. The Cloudflare tunnel still points at `localhost:5002`.

The first start moves the old `server/data/<id>/session.json` files into the database: it copies
them to `server/data/backup/json-<time>/`, checks every set reads back the same, then removes the
originals. `just check` compares the database with that backup.

Without Docker: `cd server && python -m pip install -r requirements.txt && python app.py`
(needs ffmpeg on PATH).

Other recipes: `just install` builds the Android app and installs it over USB, `just flash <env>`
flashes the firmware (`esp32`, `esp32_carrier`, `vbt_pcb`, `esp32c3`; default `esp32`),
`just monitor <env>`, and `just web` builds the web app.

## Web app (iPhone)

The same Expo app in `client/`, built for the browser. The server serves it at its own
address (`https://vbt.whiteou7.id.vn`), so iPhone users need no App Store build.

```
cd client
npm install
npm run build:web     # writes client/dist, which server/app.py serves at /
```

No server restart is needed after a build; reload the page. On the iPhone, open the
address in Safari, then Share > Add to Home Screen to open it full screen like an app.
Camera access needs https, which the Cloudflare tunnel provides.

What differs from the Android app:
- Filming in the app uses the browser's recorder, up to 1080p with sound. For 4K, film with
  the camera app: tap Own camera, Record, film, come back, Stop set, then Add video on the
  set page. It lines up by the time the video was recorded; fine-tune with Sync.
- The set keeps recording on the server while you are in the camera app. A set left running
  stops by itself after 15 minutes.
- Saving to Photos goes through the share sheet (Save Video).
- No Bluetooth in browsers: set the tracker's WiFi from its setup hotspot (VBT-Tracker-XXXX).

`npm run web` in `client/` runs a dev server on http://localhost:8081 (set the server URL in Settings).

## Mobile

Android app (Expo, React Native) in `client/`. It talks to the same server, set the
server URL in its Settings.

Needs Node, JDK 17+ and the Android SDK. `just install` finds the SDK at `E:\Android\Sdk`
on Windows (`~/Android/Sdk` elsewhere) unless `ANDROID_HOME` is set; for the manual steps
below, set `ANDROID_HOME` yourself.

```
cd client
npm install
npx expo prebuild --platform android
cd android
./gradlew assembleRelease
adb install -r app/build/outputs/apk/release/app-release.apk
```

The first build takes about 10 minutes and puts native build files in `vbt-cxx` at the
drive root, because ninja fails on Windows paths over 260 characters (see
`client/plugins/short-cxx.js`). The APK has the debug signature, which is fine for sideloading.

`npm test` in `client/` runs the metrics tests.

### Client code

```
client/src/
  app/          screens (expo-router routes); each one puts components and hooks together
  components/   ui/ (buttons, fields, cards, info button), charts/, media/ (camera, add video),
                and one folder per screen: record/, set/, history/, trends/, load/, settings/
  hooks/        screen logic: server status polling, recording a set, loading sets, the video player
  services/     talking to the server, the tracker (Bluetooth), uploads and the gallery
  lib/          pure logic and app state: metrics, estimates, trends, load plan, settings, theme
```

A file with a `.web.ts` or `.web.tsx` twin has a browser version; Metro picks the right one.
