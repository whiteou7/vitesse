# VBT tracker board

The controller board for the VBT cord tracker. It reads a quadrature encoder on the cord spool, drives a small OLED,
streams data over WiFi, and runs from a single protected LiPo cell that it charges itself.
Every off-board part, including the USB-C port and the battery, plugs into a JST connector, so the board drops into any case. The connectors stand vertically, so leave about 10 mm above the board for the plugs.

![top](docs/top.png)

## At a glance

- 2 layers, 52 × 50 × 1.6 mm, three M2 mounting holes
- ESP32-S3-WROOM-1-N16R8: WiFi and Bluetooth LE, 16 MB flash, 8 MB PSRAM, native USB
- Charges a 1-cell LiPo from USB at about 550 mA. The cell must have its own protection board, because this board has none
- Reads its own battery voltage
- 3.3 V for the ESP32 and OLED, 5.6 V for the encoder
- Charge status (charging / full) goes to the ESP32 and shows on the OLED. There are no LEDs.
- SMD parts on the top side only, ready for JLCPCB assembly. The six JST headers are through-hole and you solder them yourself

## Connectors

All are JST-PH (2.0 mm) vertical through-hole headers (B*B-PH-K-S, male pins), so the cables plug in from above, next to the board edge. They are not in the JLCPCB order: buy them with the cables and solder them in by hand. J2 and J4 are the same 4-pin part, and J3, J5 and J6 the same 2-pin part.

| Ref | Type | Pins | Goes to |
|---|---|---|---|
| J1 | JST-PH 6 | 1 D−, 2 D+, 3 CC1, 4 CC2, 5 VBUS, 6 GND | USB-C breakout |
| J2 | JST-PH 4 | 1 5V, 2 GND, 3 A, 4 B | Encoder (E38S6G5, 5–24 V) |
| J3 | JST-PH 2 | 1 +, 2 − | 1-cell LiPo with protection board |
| J4 | JST-PH 4 | 1 GND, 2 3V3, 3 SDA, 4 SCL | SSD1306 OLED, 128 × 64 |
| J5 | JST-PH 2 | 1-2 switched | Power slide switch |
| J6 | JST-PH 2 | 1 IO0, 2 GND | Config button, also BOOT |

The pinout is also printed on the back of the board.

- **USB-C breakout:** it must bring out D+, D−, CC1 and CC2, as most 16-pin breakouts do. The 5.1k CC resistors and ESD protection are on this board, so a bare breakout works with USB-C chargers. A power-only breakout charges the battery but cannot flash the ESP32.
- **Battery polarity:** many LiPo leads with a JST-PH plug are wired the opposite way round. Check that red goes to pin 1 (+) before plugging in. Nothing on the board survives a reversed cell.
- **Battery protection:** the board has none, so use a cell with its own protection board (a small PCB under the tape where the wires leave the cell). Most LiPos sold with a JST lead have one.
- **OLED pin order:** most OLED modules print GND VCC SCL SDA. Match the cable to your module, not to the J4 pin numbers.
- **No switch:** bridge JP1 to run without one.

## Pins (ESP32-S3)

| Signal | GPIO |
|---|---|
| Encoder A / B (4.7k pull-ups to 3.3 V) | IO11 / IO12 |
| OLED SDA / SCL | IO9 / IO10 |
| Config / BOOT button (J6) | IO0 |
| Battery voltage ÷ 2 | IO1 (ADC1_CH0) |
| Charging (TP4056 CHRG, low = charging) | IO41 |
| Charged (TP4056 STDBY, low = full) | IO2 |
| USB D− / D+ | IO19 / IO20 |

## Power

```
USB VBUS ─ D2 ─┬─ VSYS ─ switch (J5 / JP1) ─ VSYS_SW ─┬─ AP2112K ─ 3.3 V (ESP32, OLED)
               │                                       └─ MT3608 ── 5.6 V (encoder)
cell + ─ Q1 ───┘   (Q1 is off while USB is present; cell − is board GND)
cell + ─ TP4056 charger (550 mA, R4 = 2.2k), status to IO41 / IO2
```

- With USB plugged in, the board runs from USB and charges the cell. Without USB, Q1 connects the cell.
- The power switch cuts the 3.3 V and 5.6 V supplies. The charger keeps working with the switch off.
- Over-discharge, over-charge and short protection come from the cell's own protection board.
- The battery divider (R16/R17) draws about 20 µA even when switched off, so a 1000 mAh cell lasts years in storage.

## Firmware

The repository's `firmware/` folder has a `vbt_pcb` environment for this board:

```
cd firmware
pio run -e vbt_pcb -t upload
```

It reads the battery on IO1 and shows `bat NN%` on the OLED next to the cord position, with "charging" or "full" on the line below while USB is plugged in. The serial log prints the same once a second.
The percentage is a straight line from 3.3 V (0%) to 4.2 V (100%), so treat it as rough.
If flashing fails, hold the J6 button while plugging in USB to force download mode. The board has no button of its own, so plug one into J6 or briefly short its two pins.

## Ordering (JLCPCB)

1. PCB: upload `fab/vbt-tracker-gerbers.zip`. 2 layers, 1.6 mm, default settings.
2. Assembly: top side, `fab/bom_jlcpcb.csv` and `fab/cpl_jlcpcb.csv`.
   - Every LCSC number was checked against JLCPCB's parts search on 2026-11-11 and was in stock then. L1 (C167810) had only about 300 left, so check it first.
   - Check every part's rotation in JLC's placement preview, especially U1, U2 and the SOT-23 parts.
   - 6 part types are outside JLCPCB's basic library, at $3 each (ESP32, USBLC6, TP4056, AP2112K, MT3608, L1).
3. Through-hole JST headers, cables and off-board parts: `fab/bom_hand_parts.csv`.

## Files

| Path | What |
|---|---|
| `vbt-tracker.kicad_pro`, `.kicad_sch`, `.kicad_pcb` | KiCad 7 project |
| `vbt-tracker-schematic.pdf` | Schematic |
| `fab/` | Gerbers, drill files, BOM, placement file, hand-parts list |
| `docs/` | Board renders and the DRC report |
| `lib/` | Project symbols (TP4056, plus DW01A and 8205A from an earlier version) and the module footprint |
| `source/` | Scripts that generate the whole project |

## Checks done

- KiCad DRC: 0 errors and 0 unconnected pads. The only warnings are the module's silkscreen at the top edge and "library not in table" notes from the generator. See `docs/drc_report.txt`.
- Schematic netlist compared with the board pad by pad: 0 mismatches on 114 pads.
- **Not done:** no board has been built or powered, and the `vbt_pcb` firmware has not been compiled.

## Regenerating

Everything is generated from `source/design.py` (parts, nets, placement) with KiCad 7's Python:
`make_pcb.py` checks placement, `autoroute.py` routes (a custom grid router), `finalize.py` adds pours and silkscreen and runs DRC, `make_sch.py` draws the schematic, and `make_fab.py` writes the BOM and CPL.
You can also open `vbt-tracker.kicad_pro` in KiCad 7 or newer and edit it by hand.
