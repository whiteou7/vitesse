import sys, uuid
sys.path.insert(0,'.')
from sexp import *
from design import parts
def U(): return str(uuid.uuid4())
name=sys.argv[1]; title=sys.argv[2] if len(sys.argv)>2 else 'VBT tracker board'
ROOT=U()
libsyms={}; out=[]
def libfile(lib): return 'lib/vbt.kicad_sym' if lib=='vbt' else lib
placed=[]
X,Y,rowh=20.32,30.48,0
def snap(v): return round(v/1.27)*1.27
for p in sorted(parts,key=lambda p:(p['ref'][0] if p['ref'][0]!='U' else 'A',int(''.join(c for c in p['ref'] if c.isdigit())))):
    lib,sym=p['sym'].split(':')
    e=flat_sym(libfile(lib),sym)
    if p['sym'] not in libsyms:
        f=copy.deepcopy(e); f[1]=q(p['sym']); libsyms[p['sym']]=f
    pn=pins(e)
    xs=[x['x'] for x in pn] or [0.0]; ys=[x['y'] for x in pn] or [0.0]
    w=max(xs)-min(xs)+30; h=max(ys)-min(ys)+20
    if X+w>400: X=20.32; Y+=rowh; rowh=0
    ox=snap(X-min(xs)+12); oy=snap(Y+max(ys)+8)
    placed.append((p,e,pn,ox,oy)); X+=w; rowh=max(rowh,h)
body=[]
for p,e,pn,ox,oy in placed:
    dnp='yes' if p['dnp'] else 'no'
    props=[('Reference',p['ref']),('Value',p['value']),('Footprint',p['fp']),('Datasheet',''),('LCSC',p['lcsc']),('MPN',p['mpn'])]
    s=f'  (symbol (lib_id {q(p["sym"])}) (at {ox:.2f} {oy:.2f} 0) (unit 1) (in_bom {"no" if p["dnp"] else "yes"}) (on_board yes) (dnp {dnp}) (uuid {U()})\n'
    for k,(pk,pv) in enumerate(props):
        hide='' if pk in ('Reference','Value') else ' hide'
        s+=f'    (property {q(pk)} {q(pv)} (at {ox:.2f} {oy-3-2*k:.2f} 0) (effects (font (size 1.27 1.27)){hide}))\n'
    for x in pn: s+=f'    (pin {q(x["num"])} (uuid {U()}))\n'
    s+=f'    (instances (project {q(name)} (path "/{ROOT}" (reference {q(p["ref"])}) (unit 1))))\n  )\n'
    body.append(s)
    for x in pn:
        ax=ox+x['x']; ay=oy-x['y']
        net=p['pins'].get(x['num'])
        if net:
            a=(int(x['a'])+180)%360
            just={0:'left',180:'right',90:'left',270:'right'}[a]
            body.append(f'  (label {q(net)} (at {ax:.2f} {ay:.2f} {a}) (fields_autoplaced) (effects (font (size 1.27 1.27)) (justify {just} bottom)) (uuid {U()}))\n')
        elif x['type']!='no_connect':
            body.append(f'  (no_connect (at {ax:.2f} {ay:.2f}) (uuid {U()}))\n')
notes=["VBT tracker board v2. Nets are joined by name (labels). Every off-board part plugs into a JST connector.",
"USB: J1 (JST-PH 6) goes to a USB-C breakout: D-, D+, CC1, CC2, VBUS, GND. R1/R2 are the 5.1k CC pull-downs, U6 is ESD protection.",
"Power: VBUS -> D2 -> VSYS; battery -> Q1 (on when USB is absent) -> VSYS; VSYS -> power switch (J5, or JP1) -> VSYS_SW -> AP2112K 3V3 + MT3608 5.6V for the encoder.",
"Battery: 1-cell LiPo with its own protection board on J3. TP4056 charges at ~550 mA (R4 = 2.2k). Connectors J1-J6 are through-hole JST-PH, soldered by hand.",
"Battery reading: R16/R17 halve VBAT onto IO1 (ADC1_CH0). Charge status straight to the ESP32 (internal pull-ups): CHRG low = charging on IO41, STDBY low = full on IO2.",
"ESP32-S3 pins: ENC_A=IO11 ENC_B=IO12 SDA=IO9 SCL=IO10 config button=IO0 (J6) VBAT_ADC=IO1 CHRG=IO41 STDBY=IO2 USB D-/D+=IO19/IO20."]
for k,t in enumerate(notes):
    body.append(f'  (text {q(t)} (at 20.32 {260+6*k:.2f} 0) (effects (font (size 1.8 1.8)) (justify left bottom)) (uuid {U()}))\n')
ls='  (lib_symbols\n'+''.join('    '+dump(v,2)+'\n' for v in libsyms.values())+'  )\n'
doc=f'''(kicad_sch (version 20230121) (generator eeschema)
  (uuid {ROOT})
  (paper "A3")
  (title_block (title {q(title)}) (rev "1") (company "huzz"))
{ls}{''.join(body)}  (sheet_instances (path "/" (page "1")))
)
'''
open(f'out/{name}/{name}.kicad_sch','w').write(doc)
print('ok',len(placed))
