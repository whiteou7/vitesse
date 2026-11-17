# Shopee shopping list for the VBT tracker board

Prices were scraped from shopee.vn on 2026-11-01. They are the listed price, which is often the cheapest variant, so check the variant (4P, vertical, 22uH, and so on) before you pay. Shipping is not included. The scrape did not return seller locations, so Hanoi sellers could not be filtered. Links are in `shopee_parts.csv`.

## Parts for one board (smallest pack you can buy)

| Ref | Part | Pack | Price (VND) |
|---|---|---|---|
| U1 | ESP32-S3-WROOM-1-N16R8 module (works in place of the N8) | 1 | 135,000 |
| J1 | USB-C 16-pin SMD | 1 | 12,000 |
| U2 | TC4056A (TP4056 clone) SOP-8 | 5 | 20,900 |
| U3 | AP2112K-3.3 | 1–5 | 7,938 |
| U4 | MT3608 | 5 | 15,400 |
| L1 | 22uH power inductor, 0420 size (no 4x4 part was found) | 10 | 33,000 |
| D1 | B5819W SOD-123 | – | 3,079 |
| D2 | 1N5819WS SOD-323 (B5819WS sold only in packs of 50–100 for about 85,000) | 100 | 12,752 |
| Q1 | AO3401 | 10 | 12,407 |
| J2 | JST PH2.0 4P SMD vertical | 20 | 50,720 |
| J4 | JST SH1.0 4P SMD vertical | 10 | 15,297 |
| C | 22uF 0805 | 10 | 15,000 |
| C | 0402 capacitor kit, 1pF–10uF | 2500 | 138,938 |
| R | 0402 resistor kit, 10R–910k | 4000 | 97,196 |
| – | PH2.0 4P cable (encoder) | 1 | 13,000 |
| – | SH1.0 4P to Dupont cable (OLED). Take the female (cái) end if your OLED has pins. | 1 | 13,710 |
| | **Total** | | **596,337** |

The two 0402 kits are 236,134 of that. Without them the parts cost 360,203. Buying single values (about 8,000–20,000 per bag, 9 values) costs about the same, and the kits last for many boards.

Optional:
- SW1: the B3U-1000P button is not on Shopee. You can leave it off, because the panel button on J5 is wired to the same pin (IO0). A 3x4x2 tactile switch (2,852) does not fit the B3U pads.
- SS12D00 slide switch: 9,990, only if you need a spare.
- LiPo 503040 500mAh: 40,000, only if you need a new cell. It must have a protection board.

## Fit notes for the substitutes

- **L1:** The 0420 inductor (4.2 × 4.4 mm) is slightly larger than the 4 × 4 footprint. It should still solder on the pads, but check the space around L1 on `docs/top.png` first. The CDRH127 and CD104 parts that Shopee sells are 10–12 mm wide and do not fit.
- **D2:** 1N5819WS is in the same SOD-323 package. Its current rating is lower than the B5819WS, so it should cope with this board's load (under 0.5 A) but has less margin.
- **U1:** The N16R8 has 16 MB flash and octal PSRAM on IO35–37, which this board does not use. The firmware's 8 MB setting still works.

## Getting the bare board made

- **JLCPCB (recommended):** 5 bare boards cost about $2 plus $8–15 shipping to Vietnam, so about 250,000–400,000 VND in total, and arrive in 1–2 weeks. Upload `fab/vbt-tracker-gerbers.zip`. JLC can also assemble the board (`bom_jlcpcb.csv` and `cpl_jlcpcb.csv`), which saves you hand-soldering the 0402 parts and the module's ground pad.
- **On Shopee:** some shops take gerber files. Their listed prices are placeholders, so message the shop with the gerber zip for a real quote.
  - "Gia công PCB mạch in chất lượng, số lượng từ 5C" (listed at 10,000): https://shopee.vn/Gia-công-PCB-mạch-in-chất-lượng-Số-lượng-từ-5C-Rất-nhiều-i.274918222.55111911984
  - "Nhận thiết kế, gia công mạch in PCB, SMT mạch linh kiện" (listed at 250,000; also offers SMT assembly): https://shopee.vn/Nhận-thiết-kế-Gia-công-mạch-in-PCB-Sao-chép-mạch-điện-tử-theo-yêu-cầu-SMT-mạch-linh-kiện-i.42338034.27612773844
  - "Thiết kế PCB, gia công mạch điện tử theo yêu cầu" (listed at 500,000): https://shopee.vn/Thiết-kế-PCB-gia-công-mạch-điện-tử-theo-yêu-cầu-i.1391612668.52067836818
- Facebook groups were not searched, because this session has no browser access.

## Hand assembly warnings

- The ESP32-S3 module has a ground pad underneath. Solder it with hot air or a hotplate. A soldering iron cannot reach it.
- The USB-C 16-pin connector and the 0402 parts need flux, fine solder and a magnifier. Solder paste plus a cheap hotplate is the easiest way to do them.
