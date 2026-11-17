# VBT tracker board (v1)

A 2-layer, 31 × 41 mm board that replaces the DevKit, the TP4056 module and the loose wiring in the
electronics bay of the v5/v6 case. It lies flat on the bay floor between the battery and the USB end wall.

![top](docs/top.png)

## What is on it

| Block | Part | Why |
|---|---|---|
| MCU | ESP32-S3-WROOM-1-N8 | WiFi + BLE like before. Native USB, so no USB-serial chip is needed (it would not fit). |
| USB-C | HRO TYPE-C-31-M-12 | Charging and flashing. It lines up with the existing USB opening in the end wall. |
| Charger | TP4056, R4 = 3.9k, about 300 mA | Charges the 1-cell LiPo from USB. |
| Power path | B5819WS + AO3401A | Runs from USB when it is plugged in and from the battery otherwise. |
| 3.3 V | AP2112K-3.3 (600 mA) | ESP32 and OLED. |
| 5 V | MT3608 boost, 5.1 V | The E38S6G5 encoder needs 5 to 24 V. |
| Encoder | J2, JST-PH 4-pin vertical: 1 5V, 2 GND, 3 A, 4 B | 4.7k pull-ups to 3.3 V on A and B. |
| OLED | J4, JST-SH 4-pin vertical, Qwiic order: 1 GND, 2 3V3, 3 SDA, 4 SCL | Use a ready-made JST-SH (Qwiic) to female Dupont cable on the OLED's header. **Check the order on your OLED** (most print GND VCC SCL SDA). |
| Battery | J3, wire pads: 1 = + (square pad), 2 = − | The cell must have its own protection board, as normal LiPo pouch cells with leads do. |
| Panel | J5, wire pads: 1-2 power switch (existing slide switch), 3-4 config button | Bridge JP1 to run without a switch. |
| Button | SW1 BOOT (IO0) | Config mode and download mode. |

## Pins (ESP32-S3)

| Signal | GPIO |
|---|---|
| Encoder A / B | IO11 / IO12 |
| OLED SDA / SCL | IO9 / IO10 |
| Config button | IO0 |
| USB D− / D+ | IO19 / IO20 |

The firmware has a matching `vbt_pcb` environment: `cd firmware && pio run -e vbt_pcb -t upload`.
The old `esp32` environment for the DevKit is unchanged.

## Fit in the case

- Board outline: x 45.0 to 75.7, y −20.7 to 20.7 in case coordinates. The corners at the USB end are cut out for the lid screw posts. The edge facing the battery sits 0.4 mm from the 5 mm battery slot.
- Stick it to the floor with **1 to 1.5 mm double-sided foam tape**. That lifts the USB-C port to the middle of the wall opening (z 5 to 10 mm). The underside has no parts.
- The port's mouth sits about 1.1 mm into the 3 mm wall. A thick cable plug may not seat fully. If that happens, open the outside of the USB hole to about 13 × 7.5 mm for 2 mm depth.
- The antenna faces the y+ wall (the switch side). Nothing metal should sit over it.

## Ordering (JLCPCB)

1. PCB: upload `fab/vbt-tracker-gerbers.zip`. 2 layers, 1.6 mm, default settings.
2. Assembly: top side, `fab/bom_jlcpcb.csv` and `fab/cpl_jlcpcb.csv`.
   - Rows marked "confirm number + stock" carry LCSC part numbers from memory. Search the MPN on LCSC and fix the number if it differs.
   - Check every part's rotation in JLC's placement preview, especially U1, U2, J1, J2, J4 and the SOT-23 parts. Rotation conventions differ between KiCad and JLC.
3. Hand parts and cables: `fab/bom_hand_parts.csv`.

## Checks done

- KiCad DRC: 0 errors and 0 unconnected pads. Only silkscreen warnings remain (text clipped at the board edge), plus "library not in table" notes from the generator. See `docs/drc_report.txt`.
- Schematic netlist compared with the board pad by pad: 0 mismatches.
- **Not done:** no board has been built or powered, and the `vbt_pcb` firmware environment has not been compiled yet.

## Regenerating

Everything is generated from `source/design.py` (parts, nets, placement) with KiCad 7's Python:
`make_pcb.py` checks placement, `autoroute.py` routes (a custom grid router), `finalize.py` adds pours and silkscreen and runs DRC, `make_sch.py` draws the schematic, and `make_fab.py` writes the BOM and CPL.
You can also open `vbt-tracker.kicad_pro` in KiCad 7 or newer and edit it by hand.
