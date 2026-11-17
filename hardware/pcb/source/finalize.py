import pcbnew, sys, json, os
sys.path.insert(0,'.')
from make_pcb import build, V, mm, OX, OY
from design import power_nets, parts
name='vbt-tracker'; d=f'out/{name}'; path=f'{d}/{name}.kicad_pcb'
R=json.load(open(f'{d}/route.json'))
b,fps,nets,pts=build(path)
ds=b.GetDesignSettings()
ds.m_MinClearance=mm(0.15); ds.m_TrackMinWidth=mm(0.15); ds.m_ViasMinSize=mm(0.5); ds.m_MinThroughDrill=mm(0.3)
ds.m_CopperEdgeClearance=mm(0.3); ds.m_HoleToHoleMin=mm(0.25); ds.m_HoleClearance=mm(0.2)
nc=ds.m_NetSettings.m_DefaultNetClass; nc.SetClearance(mm(0.15)); nc.SetTrackWidth(mm(0.2)); nc.SetViaDiameter(mm(0.6)); nc.SetViaDrill(mm(0.3))
L={0:pcbnew.F_Cu,1:pcbnew.B_Cu}
for net,w,l,a,c in R['segs']:
    t=pcbnew.PCB_TRACK(b); t.SetStart(V(*a)); t.SetEnd(V(*c)); t.SetWidth(mm(w)); t.SetLayer(L[l]); t.SetNet(nets[net]); b.Add(t)
seen=set()
for net,(x,y) in R['vias']:
    k=(round(x,3),round(y,3))
    if k in seen: continue
    seen.add(k)
    v=pcbnew.PCB_VIA(b); v.SetPosition(V(x,y)); v.SetWidth(mm(0.6)); v.SetDrill(mm(0.3)); v.SetNet(nets[net]); v.SetViaType(pcbnew.VIATYPE_THROUGH); v.SetLayerPair(pcbnew.F_Cu,pcbnew.B_Cu); b.Add(v)
def add_zone(layer):
    z=pcbnew.ZONE(b); z.SetLayer(layer); z.SetNet(nets['GND'])
    poly=pcbnew.SHAPE_LINE_CHAIN()
    for (x,y) in pts: poly.Append(mm(x+OX),mm(y+OY))
    poly.SetClosed(True); z.Outline().AddOutline(poly)
    z.SetLocalClearance(mm(0.2)); z.SetMinThickness(mm(0.2)); z.SetThermalReliefGap(mm(0.25)); z.SetThermalReliefSpokeWidth(mm(0.3))
    z.SetPadConnection(pcbnew.ZONE_CONNECTION_FULL); z.SetIslandRemovalMode(pcbnew.ISLAND_REMOVAL_MODE_ALWAYS)
    b.Add(z)
add_zone(pcbnew.F_Cu); add_zone(pcbnew.B_Cu)
import math
from design import HOLE_KEEPOUT
for ref,fp_ in fps.items():
  for pad in fp_.Pads():
    if pad.GetAttribute()==pcbnew.PAD_ATTRIB_NPTH:
        z=pcbnew.ZONE(b); z.SetIsRuleArea(True); z.SetDoNotAllowCopperPour(True); z.SetDoNotAllowTracks(False); z.SetDoNotAllowVias(False); z.SetDoNotAllowPads(False); z.SetDoNotAllowFootprints(False)
        ls=pcbnew.LSET(); ls.AddLayer(pcbnew.F_Cu); ls.AddLayer(pcbnew.B_Cu); z.SetLayerSet(ls)
        c=pad.GetPosition(); r=mm(HOLE_KEEPOUT if ref.startswith('H') else 0.65); ch=pcbnew.SHAPE_LINE_CHAIN()
        for k in range(16): ch.Append(int(c.x+r*math.cos(k*math.pi/8)),int(c.y+r*math.sin(k*math.pi/8)))
        ch.SetClosed(True); z.Outline().AddOutline(ch); b.Add(z)
# silkscreen
def silk(text,x,y,size=0.7,rot=0,layer=pcbnew.F_SilkS):
    t=pcbnew.PCB_TEXT(b); t.SetText(text); t.SetPosition(V(x,y)); t.SetLayer(layer)
    t.SetTextSize(pcbnew.VECTOR2I(mm(size),mm(size))); t.SetTextThickness(mm(0.12)); t.SetTextAngleDegrees(rot)
    if layer==pcbnew.B_SilkS: t.SetMirrored(True)
    b.Add(t)
for r,fp in fps.items():
    fp.Reference().SetVisible(False); fp.Value().SetVisible(False)
for (txt,x,y,sz,rot,ly) in json.load(open('silk.json')) if os.path.exists('silk.json') else []:
    silk(txt,x,y,sz,rot,pcbnew.F_SilkS if ly=='F' else pcbnew.B_SilkS)
filler=pcbnew.ZONE_FILLER(b); filler.Fill(b.Zones())
pcbnew.SaveBoard(path,b)
b2=pcbnew.LoadBoard(path)
rep=f'{d}/drc.rpt'
pcbnew.WriteDRCReport(b2,rep,pcbnew.EDA_UNITS_MILLIMETRES,True)
print(open(rep).read()[:200])
