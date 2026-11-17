import csv, sys, collections
sys.path.insert(0,'.')
from design import parts
d='out/vbt-tracker/fab'
unsure={'C2913202','C51721','C25799','C167219','C295747','C160390','C231329','C191023','C15525','C25744'}
groups=collections.OrderedDict()
for p in parts:
    if p['dnp']: continue
    k=(p['value'],p['fp'].split(':')[1],p['lcsc'],p['mpn'])
    groups.setdefault(k,[]).append(p['ref'])
with open(f'{d}/bom_jlcpcb.csv','w',newline='') as f:
    w=csv.writer(f); w.writerow(['Comment','Designator','Footprint','LCSC Part #','MPN / description','Qty','Check'])
    for (val,fp,lcsc,mpn),refs in groups.items():
        w.writerow([val,','.join(refs),fp,lcsc,mpn,len(refs),'confirm number + stock' if lcsc in unsure else ''])
with open(f'{d}/bom_hand_parts.csv','w',newline='') as f:
    w=csv.writer(f); w.writerow(['Designator','What','Notes'])
    for p in parts:
        if p['dnp']: w.writerow([p['ref'],p['value'],p['desc']])
    w.writerow(['-','LiPo cell with protection board','fits the existing 5 x 40 x 30 mm slot; solder leads to J3 (+ is pin 1, square pad)'])
    w.writerow(['-','SS12D00 slide switch','existing switch slot; wire to J5 pins 1-2'])
    w.writerow(['-','momentary push button (optional)','config button; wire to J5 pins 3-4'])
    w.writerow(['-','JST-PH 4-pin cable','encoder to J2'])
    w.writerow(['-','JST-SH 4-pin (Qwiic) to female Dupont cable','OLED to J4; check the OLED pin order (GND VCC SCL SDA on most modules)'])
rows=list(csv.reader(open(f'{d}/pos_raw.csv')))[1:]
dnp={p['ref'] for p in parts if p['dnp']}
with open(f'{d}/cpl_jlcpcb.csv','w',newline='') as f:
    w=csv.writer(f); w.writerow(['Designator','Mid X','Mid Y','Layer','Rotation'])
    for r in rows:
        if r[0] in dnp: continue
        w.writerow([r[0],f'{float(r[3]):.3f}mm',f'{float(r[4]):.3f}mm','Top',f'{float(r[5]):.0f}'])
print(open(f'{d}/bom_jlcpcb.csv').read())
