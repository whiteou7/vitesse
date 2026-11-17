# Power, switch and button for the v7 case (DevKit build)

Prices scraped from shopee.vn on 2026-11-01 with Apify (listed price, shipping not included).
The scrape returned no seller location and no product descriptions, so Hanoi sellers could not be
filtered and module sizes are not known. Measure each module when it arrives; the bay gets sized from those numbers.

## Recommended set

| Part | Why | Price (VND) | Link |
|---|---|---|---|
| LiPo 503450, 1000 mAh, with protection board (listing states 5 x 34 x 50 mm) | Flat cell that can lie on the bay floor | 66,000 | https://shopee.vn/Pin-Lithium-Polymer-LiPo-3.7V-1000mAh-503450-Pin-Sạc-Có-Mạch-Bảo-Vệ-(-5x34x50mm-)-i.889077761.50770072881 |
| TP4056 charger, USB-C, with protection | Charges the cell | 6,000 | https://shopee.vn/Mạch-sạc-pin-lithium-TP4056-cổng-Type-C-có-bảo-vệ-an-toàn-i.15620590.23159637036 |
| MT3608 boost module | Makes 5 V for the DevKit VIN and the encoder | 12,978 | https://shopee.vn/Mạch-Boost-Tăng-Áp-MT3608-2A-Dc-Dc-Hiệu-Suất-Hơn-93-Điện-Áp-Vào-2V-24V-Ra-5V-28V-Kích-Thước-Nhỏ-Gọn-i.1488783168.28386521092 |
| SS12D00 slide switch, 3 pin | Power on/off | 9,990 | https://shopee.vn/Công-tắc-gạt-SS-12D00-3Pin-i.90668226.27135364421 |
| 6x6 tactile button, pick the 10 mm tall variant | External config button (to GPIO0 and GND) | 6,860 | https://shopee.vn/🔘-Nút-Nhấn-4-Chân-6x6x5mm-6x6x10mm-(Tact-Switch)-–-Công-Tắc-Nhấn-Mini-Cho-Mạch-Điện-Tử-i.1610645505.43780616858 |
| **Total** | | **101,828** | |

Cheaper cell: same 503450 size, 50,000, no stated dimensions:
https://shopee.vn/Pin-sạc-Li-Po-3.7V-1000mA-503450-(Li-Polyme)-cho-Loa-Bluetooth-Camera-hành-trình-khoá-vân-tay-định-vị-GPS-i.54915183.3955382090

## One-board alternative (charge + 5 V boost in one module)

- "Mạch tăng áp tích hợp sạc xả cổng Type-C 5v 2A", 23,000: https://shopee.vn/Mạch-tăng-áp-tích-hợp-sạc-xả-cổng-Type-C-5v-2A-dùng-cho-pin-18650-i.1552574831.42876839679
- MH-CD42, 27,857: https://shopee.vn/Mạch-Sạc-Bảo-Vệ-Pin-Lithium-ion-3.7-4.2v-có-Tích-Hợp-Tăng-áp-5V-2A-MH-CD42-i.1510124588.29881548390

These replace the TP4056 + MT3608 pair. Power-bank chips like these often switch the 5 V output off when the
load is light, which would cut the tracker. The listings don't say whether these do, so the two-module set is the safer pick.

## Wiring

Cell -> TP4056 B+/B- ; TP4056 OUT+ -> slide switch -> MT3608 IN+ ; OUT- -> MT3608 IN- ;
MT3608 OUT+ -> DevKit VIN and encoder 5 V ; MT3608 OUT- -> GND.
**Set the MT3608 to 5.0 V with a multimeter before connecting anything.** It is adjustable up to about 28 V and can arrive set high.
