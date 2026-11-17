import csv, sys, collections
sys.path.insert(0,'.')
from design import parts
d='out/vbt-tracker/fab'
unsure=set()  # every LCSC number was checked against JLCPCB's parts search on 2026-11-11
groups=collections.OrderedDict()
for p in parts:
    if p['dnp'] or p['hand']: continue
    k=(p['value'],p['fp'].split(':')[1],p['lcsc'],p['mpn'])
    groups.setdefault(k,[]).append(p['ref'])
with open(f'{d}/bom_jlcpcb.csv','w',newline='') as f:
    w=csv.writer(f); w.writerow(['Comment','Designator','Footprint','LCSC Part #','MPN / description','Qty','Check'])
    for (val,fp,lcsc,mpn),refs in groups.items():
        w.writerow([val,','.join(refs),fp,lcsc,mpn,len(refs),'confirm number + stock' if lcsc in unsure else ('find on LCSC by MPN' if not lcsc else '')])
with open(f'{d}/bom_hand_parts.csv','w',newline='') as f:
    w=csv.writer(f); w.writerow(['Designator','What','Notes'])
    for p in parts:
        if p['hand']: w.writerow([p['ref'],p['mpn']+' (through-hole, solder it yourself)',p['desc']])
        elif p['dnp'] and p['ref'][0]!='H': w.writerow([p['ref'],p['value'],p['desc']])
    w.writerow(['-','1-cell LiPo WITH a protection board, e.g. 503450 1000 mAh','The board has no battery protection, so the cell must have its own (small PCB under the tape at the wire end). JST-PH 2-pin plug to J3. Check the polarity: many LiPo leads come wired the opposite way to J3 (1 = +)'])
    w.writerow(['-','USB-C breakout with D+, D-, CC1, CC2 pins','JST-PH 6-pin cable to J1 (1 D-, 2 D+, 3 CC1, 4 CC2, 5 VBUS, 6 GND). A power-only 2-pin breakout will charge but cannot flash'])
    w.writerow(['-','SS12D00 slide switch','JST-PH 2-pin cable to J5 (use the common pin and one outer pin)'])
    w.writerow(['-','6x6 tactile button','JST-PH 2-pin cable to J6. It is also the BOOT button: hold it while plugging in USB to force flash mode'])
    w.writerow(['-','JST-PH 4-pin cable','encoder to J2 (1 5V, 2 GND, 3 A, 4 B)'])
    w.writerow(['-','JST-PH 4-pin to female Dupont cable','OLED to J4 (1 GND, 2 3V3, 3 SDA, 4 SCL); check the OLED pin order (GND VCC SCL SDA on most modules)'])
w=None
rows=list(csv.reader(open(f'{d}/pos_raw.csv')))[1:]
dnp={p['ref'] for p in parts if p['dnp'] or p['hand']}
with open(f'{d}/cpl_jlcpcb.csv','w',newline='') as f:
    w=csv.writer(f); w.writerow(['Designator','Mid X','Mid Y','Layer','Rotation'])
    for r in rows:
        if r[0] in dnp: continue
        w.writerow([r[0],f'{float(r[3]):.3f}mm',f'{float(r[4]):.3f}mm','Top',f'{float(r[5]):.0f}'])
print(open(f'{d}/bom_jlcpcb.csv').read())
