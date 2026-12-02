set windows-shell := ["powershell.exe", "-NoLogo", "-NoProfile", "-Command"]

# Gradle needs the SDK; default to where it lives on this PC when ANDROID_HOME isn't set
export ANDROID_HOME := env("ANDROID_HOME", if os_family() == "windows" { "E:/Android/Sdk" } else { home_directory() / "Android" / "Sdk" })

# List the recipes
default:
    @just --list

# Start the server in Docker (rebuilds the image when the server code changed)
start:
    docker compose up -d --build

# Stop the server
stop:
    docker compose down

# Follow the server's log
logs:
    docker compose logs -f --tail 200

# Build the Android app and install it on the phone connected over USB (USB debugging on)
install: _prebuild _apk
    & "{{ANDROID_HOME}}/platform-tools/adb" install -r client/android/app/build/outputs/apk/release/app-release.apk

# Prebuild rewrites android/ and makes Gradle rebuild everything (~8 min instead of ~2), so it runs only
# when app.json, the package files or the config plugins changed since the last one.
[working-directory: 'client']
_prebuild:
    $h = ((Get-FileHash app.json, package.json, package-lock.json, plugins/*.js).Hash -join ''); if ((Test-Path android/.prebuild-hash) -and (Get-Content android/.prebuild-hash) -eq $h) { 'Native config unchanged, skipping prebuild' } else { npm install; if ($?) { npx expo prebuild --platform android }; if ($?) { Set-Content android/.prebuild-hash $h } }

[working-directory: 'client/android']
_apk:
    ./gradlew assembleRelease

# Build the web app the server serves (no restart needed, reload the page)
[working-directory: 'client']
web:
    npm install
    npm run build:web

# Flash the firmware: just flash [esp32 | esp32_carrier | vbt_pcb | esp32c3]
[working-directory: 'firmware']
flash board="esp32":
    pio run -e {{board}} -t upload

# Serial monitor for a board
[working-directory: 'firmware']
monitor board="esp32":
    pio device monitor -e {{board}}

# Run the server tests inside the container image
test:
    docker compose run --rm --no-deps server sh -c "python test_analysis.py && python test_app.py && python test_trim.py && python test_attach.py"

# Compare the database with the JSON backup made by the migration
check:
    docker compose run --rm --no-deps server python store.py check
