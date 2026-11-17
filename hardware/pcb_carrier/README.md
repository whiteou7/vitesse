# VBT carrier board (bare PCB for the DevKit build)

A plain 2-layer board, 54 × 49 mm, with no SMT assembly. You solder the parts you already have
straight onto it: the 30-pin ESP32 DevKit V1, the wires to the 0.96" OLED, the encoder wires, the battery module's
5 V output and the power switch. The custom ESP32-S3 board in `hardware/pcb` is separate and unchanged.

![top](docs/top.png)

## What goes where

| Ref | Part | Holes | Notes |
|---|---|---|---|
| U1 | ESP32 DevKit V1, 30 pin (DOIT / FEIYANG) | 2 × 15, rows 25.4 mm apart | Chip side up, micro-USB at the left board edge. Solder the DevKit's own pin headers through the board. |
| J3 | Wires to the OLED (0.96" SSD1306, I2C) | 4, left to right GND, VCC, SCK, SDA | The OLED is mounted off the board; only its 4 wires are soldered here. VCC is 3.3 V. |
| J2 | Encoder (E38S6G5) | 4: 5V, GND, A, B | Solder the 4 encoder wires here. 5V is the switched battery 5 V. |
| J1 | Battery module output | 2: 5V, GND | Square pad is 5V. |
| SW1 | SS12D00 slide switch, 3 pin | middle hole + 2 slots | The outer holes are slots, so any pin pitch from 2.0 to 4.7 mm fits. Middle pin is common; sliding toward "ON" connects the battery to VIN. |
| H1–H3 | M3 mounting holes | | |

## Pins

| Signal | DevKit pin | Change from the hand-wired build |
|---|---|---|
| Encoder A / B | D13 / D14 | same |
| OLED SCL / SDA | **D18 / D19** | moved from D22 / D21 so the OLED holes line up under the DevKit without crossing traces |
| OLED VCC | 3V3 | same |
| Encoder 5V, DevKit VIN | battery 5V through SW1 | |
| Config button | onboard BOOT (IO0) | same |

Flash it with the new PlatformIO environment, which uses those pins:

```
cd firmware
pio run -e esp32_carrier -t upload
```

The default `esp32` environment still uses D21 / D22, so a hand-wired DevKit keeps working.

## Power

```
battery module 5V ─ SW1 ─┬─ DevKit VIN (DevKit's own regulator makes 3.3 V for the ESP32 and OLED)
                         └─ encoder 5V
battery module GND ─ ground (both layers are ground pours)
```

- The DevKit's USB port still works for flashing. On most DOIT boards USB 5 V reaches VIN through a diode,
  so with the switch on and USB plugged in, the USB port also feeds the battery module's output. That is normally harmless,
  but switch off before flashing if your battery module behaves oddly.
- No resistors on the board: the encoder's A / B lines use the ESP32's internal pull-ups, which the firmware turns on.
- No copper is under the DevKit's antenna end (the white area on the right of the top render).

## Check before ordering

- **Row spacing.** Measure your DevKit: the two pin rows should be 25.4 mm (1.0") apart, centre to centre. Some
  narrow 30-pin clones use 22.86 mm (0.9"); if yours does, the board needs regenerating.
- **USB end.** The board's left edge sits about 5 mm left of the VIN / 3V3 pins, which should leave the micro-USB plug
  hanging just past the board edge. Hold the DevKit over a 1:1 print of `docs/top.png` to check.
- **OLED wiring.** The holes are GND, VCC, SCK, SDA. Match each wire to the label printed on your OLED module, not to its position.

## Ordering (JLCPCB or any PCB shop)

Upload `fab/vbt-carrier-gerbers.zip`. 2 layers, 1.6 mm, default settings. No assembly, no BOM, no CPL.
The switch slots are plated slots (shown in the PTH drill file), which JLCPCB makes at no extra cost.

## Files

| Path | What |
|---|---|
| `vbt-carrier.kicad_pcb`, `.kicad_pro` | KiCad 7 board (no schematic; the board is the source) |
| `fab/` | Gerbers and drill files, and the zip to upload |
| `docs/` | Top and bottom renders, DRC report |
| `source/make_carrier.py` | Script that generates the whole board: `python3 source/make_carrier.py .` with KiCad 7's Python |

## Checks done

- KiCad DRC: 0 errors, 0 unconnected pads. The only warnings are "library not in table" notes from the generator. See `docs/drc_report.txt`.
- `pio run -e esp32_carrier` compiles (espressif32 8.0.0, 2026-11-11). It has not been flashed to a board.
- **Not done:** no board has been made, and the DevKit dimensions are from the product photo and the common DOIT layout, not measured.
