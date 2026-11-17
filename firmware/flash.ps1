# Builds the firmware and flashes the ESP32. Run from anywhere: .\firmware\flash.ps1
# PlatformIO finds the board's COM port by itself.
Set-Location $PSScriptRoot
python -m platformio run -e esp32 -t upload  # DevKit; the custom PCB is -e vbt_pcb
exit $LASTEXITCODE
