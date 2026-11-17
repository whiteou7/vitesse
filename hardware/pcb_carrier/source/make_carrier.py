# Bare carrier board for a 30-pin ESP32 DevKit V1 (DOIT / FEIYANG). Everything is hand-soldered.
# Board coordinates in mm, origin at the top-left corner, Y down. Run with KiCad 7's Python:
#   python3 make_carrier.py <out_dir>
import pcbnew, sys, os, math

OUT = sys.argv[1] if len(sys.argv) > 1 else '.'
NAME = 'vbt-carrier'
OX, OY = 100.0, 100.0
W, H = 54.0, 49.0
FPLIB = '/usr/share/kicad/footprints'

def V(x, y): return pcbnew.VECTOR2I(pcbnew.FromMM(OX + x), pcbnew.FromMM(OY + y))
def mm(v): return pcbnew.FromMM(v)

b = pcbnew.BOARD()
ds = b.GetDesignSettings()
ds.SetCopperLayerCount(2)
ds.m_TrackMinWidth = mm(0.2)
ds.m_MinClearance = mm(0.2)
ds.m_ViasMinSize = mm(0.6)
ds.m_HoleClearance = mm(0.25)
ds.m_CopperEdgeClearance = mm(0.4)
ds.m_NetSettings.m_DefaultNetClass.SetClearance(mm(0.2))

nets = {}
def net(n):
    if n not in nets:
        ni = pcbnew.NETINFO_ITEM(b, n); b.Add(ni); nets[n] = ni
    return nets[n]

# ---------------------------------------------------------------- DevKit pin map (pins point down into the carrier)
P = 2.54
X0 = 5.0                 # first pin (VIN / 3V3), about 5.5 mm in from the DevKit's USB end
Y_TOP, Y_BOT = 12.0, 12.0 + 25.4   # the two header rows are 25.4 mm (1.0") apart
TOP = ['VIN','GND','D13','D12','D14','D27','D26','D25','D33','D32','D35','D34','VN','VP','EN']
BOT = ['3V3','GND','D15','D2','D4','RX2','TX2','D5','D18','D19','D21','RX0','TX0','D22','D23']
SIG = {'VIN':'+5V_SW','GND':'GND','3V3':'+3V3','D13':'ENC_A','D14':'ENC_B','D18':'SCL','D19':'SDA'}
def pin_xy(label_row, i): return (X0 + i * P, Y_TOP if label_row == 'T' else Y_BOT)

def new_fp(ref, value, x, y, desc=''):
    fp = pcbnew.FOOTPRINT(b)
    fp.SetReference(ref); fp.SetValue(value)
    fp.SetPosition(V(x, y))
    fp.Reference().SetVisible(False); fp.Value().SetVisible(False)
    if desc: fp.SetDescription(desc)
    b.Add(fp)
    return fp

def tht(fp, num, dx, dy, netname, drill=1.0, size=1.7, shape=pcbnew.PAD_SHAPE_CIRCLE, sx=None, sy=None, dslot=None):
    p = pcbnew.PAD(fp)
    p.SetNumber(num)
    p.SetAttribute(pcbnew.PAD_ATTRIB_PTH)
    p.SetShape(shape)
    p.SetSize(pcbnew.VECTOR2I(mm(sx or size), mm(sy or size)))
    if dslot:
        p.SetDrillShape(pcbnew.PAD_DRILL_SHAPE_OBLONG); p.SetDrillSize(pcbnew.VECTOR2I(mm(dslot[0]), mm(dslot[1])))
    else:
        p.SetDrillSize(pcbnew.VECTOR2I(mm(drill), mm(drill)))
    p.SetLayerSet(pcbnew.PAD.PTHMask())
    fp.Add(p)
    p.SetPos0(pcbnew.VECTOR2I(mm(dx), mm(dy))); p.SetPosition(pcbnew.VECTOR2I(fp.GetPosition().x + mm(dx), fp.GetPosition().y + mm(dy)))
    if netname: p.SetNet(net(netname))
    return p

def silk_line(fp, x1, y1, x2, y2, layer=pcbnew.F_SilkS, w=0.15):
    s = pcbnew.FP_SHAPE(fp, pcbnew.SHAPE_T_SEGMENT)
    s.SetStart(V(x1, y1)); s.SetEnd(V(x2, y2)); s.SetLayer(layer); s.SetWidth(mm(w))
    s.SetLocalCoord(); fp.Add(s)
def rect(fp, x1, y1, x2, y2, layer, w=0.12):
    for a, c in (((x1,y1),(x2,y1)),((x2,y1),(x2,y2)),((x2,y2),(x1,y2)),((x1,y2),(x1,y1))):
        silk_line(fp, *a, *c, layer=layer, w=w)

# U1: the DevKit
u1 = new_fp('U1', 'ESP32 DevKit V1 30-pin', X0, Y_TOP, 'DOIT / FEIYANG ESP32 DevKit V1, 30 pins, rows 25.4 mm apart')
for i, lab in enumerate(TOP):
    x, y = pin_xy('T', i)
    tht(u1, str(i + 1), x - X0, 0, SIG.get(lab), shape=pcbnew.PAD_SHAPE_RECT if i == 0 else pcbnew.PAD_SHAPE_CIRCLE)
for i, lab in enumerate(BOT):
    x, y = pin_xy('B', i)
    tht(u1, str(16 + i), x - X0, Y_BOT - Y_TOP, SIG.get(lab))
# DevKit body (approx. 51.4 x 28.4 mm) and the antenna end
rect(u1, X0 - 5.5, Y_TOP - 1.5, X0 - 5.5 + 51.4, Y_BOT + 1.5, pcbnew.F_Fab)
rect(u1, X0 - 5.5, Y_TOP - 1.5, X0 - 5.5 + 51.4, Y_BOT + 1.5, pcbnew.F_CrtYd, 0.05)

# J1: battery module output (5 V and GND), two wire holes
j1 = new_fp('J1', 'BATTERY 5V', 38.5, 6.0, 'Battery module output: 5V, GND')
tht(j1, '1', 0, 0, '+5V_BAT', drill=1.2, size=2.0, shape=pcbnew.PAD_SHAPE_RECT)
tht(j1, '2', P, 0, 'GND', drill=1.2, size=2.0)

# SW1: SS12D00-style SPDT slide switch. The outer holes are slots so pin pitches from 2.0 to 4.7 mm all fit.
SWX, SWY = 29.0, 5.5
sw = new_fp('SW1', 'SS12D00', SWX, SWY, 'SPDT slide switch, middle pin = common')
tht(sw, '2', 0, 0, '+5V_BAT', drill=1.0, size=1.6)                                     # common
tht(sw, '1', -3.35, 0, '+5V_SW', shape=pcbnew.PAD_SHAPE_OVAL, sx=4.3, sy=1.6, dslot=(3.6, 0.9))   # ON side
tht(sw, '3', 3.35, 0, None, shape=pcbnew.PAD_SHAPE_OVAL, sx=4.3, sy=1.6, dslot=(3.6, 0.9))       # OFF side, not connected
rect(sw, SWX - 6.0, SWY - 1.9, SWX + 6.0, SWY + 1.9, pcbnew.F_SilkS)

# J2: encoder, 4 holes at 2.54 mm, right above VIN / GND / D13 / D12
j2 = new_fp('J2', 'ENCODER', X0, 6.0, 'Encoder: 5V, GND, A, B')
for k, n in enumerate(['+5V_SW', 'GND', 'ENC_A', 'ENC_B']):
    tht(j2, str(k + 1), k * P, 0, n, shape=pcbnew.PAD_SHAPE_RECT if k == 0 else pcbnew.PAD_SHAPE_CIRCLE)

# J3: OLED wires (the OLED itself is mounted off-board), GND VCC SCK SDA left to right, SCK / SDA straight below D18 / D19
OLED_X = X0 + 8 * P - 2 * P   # pin 1 (GND)
OLED_Y = 43.5
j3 = new_fp('J3', 'OLED', OLED_X, OLED_Y, 'Wires to the SSD1306 OLED: GND, VCC, SCK, SDA')
for k, n in enumerate(['GND', '+3V3', 'SCL', 'SDA']):
    tht(j3, str(k + 1), k * P, 0, n, shape=pcbnew.PAD_SHAPE_RECT if k == 0 else pcbnew.PAD_SHAPE_CIRCLE)


# Mounting holes, M3
for k, (x, y) in enumerate([(W - 3.5, 3.5), (3.5, H - 3.5), (W - 3.5, H - 3.5)], 1):
    fp = pcbnew.FootprintLoad(FPLIB + '/MountingHole.pretty', 'MountingHole_3.2mm_M3')
    fp.SetReference(f'H{k}'); fp.SetValue('M3'); fp.SetPosition(V(x, y)); b.Add(fp)
    fp.Reference().SetVisible(False); fp.Value().SetVisible(False)

# ---------------------------------------------------------------- outline
def edge(x1, y1, x2, y2):
    s = pcbnew.PCB_SHAPE(b); s.SetShape(pcbnew.SHAPE_T_SEGMENT)
    s.SetStart(V(x1, y1)); s.SetEnd(V(x2, y2)); s.SetLayer(pcbnew.Edge_Cuts); s.SetWidth(mm(0.1)); b.Add(s)
for a, c in (((0,0),(W,0)),((W,0),(W,H)),((W,H),(0,H)),((0,H),(0,0))):
    edge(*a, *c)

# ---------------------------------------------------------------- tracks
def track(pts, n, w, layer=pcbnew.F_Cu):
    for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
        t = pcbnew.PCB_TRACK(b); t.SetStart(V(x1, y1)); t.SetEnd(V(x2, y2))
        t.SetWidth(mm(w)); t.SetLayer(layer); t.SetNet(net(n)); b.Add(t)
def via(x, y, n):
    v = pcbnew.PCB_VIA(b); v.SetPosition(V(x, y)); v.SetWidth(mm(0.7)); v.SetDrill(mm(0.35))
    v.SetNet(net(n)); b.Add(v)
B = pcbnew.B_Cu
c_vin = pin_xy('T', 0); c_gnd = pin_xy('T', 1); c_d13 = pin_xy('T', 2); c_d14 = pin_xy('T', 4)
c_3v3 = pin_xy('B', 0); c_d18 = pin_xy('B', 8); c_d19 = pin_xy('B', 9)

# battery + -> switch common (top, above the switch)
track([(38.5, 6.0), (38.5, 2.6), (SWX, 2.6), (SWX, SWY)], '+5V_BAT', 0.6)
# switch ON side -> DevKit VIN (bottom), encoder 5V -> VIN (top)
track([(SWX - 3.35, SWY), (SWX - 3.35, 9.3), (6.3, 9.3), (X0, 10.6), c_vin], '+5V_SW', 0.6, B)
track([(X0, 6.0), c_vin], '+5V_SW', 0.6)
track([(X0 + P, 6.0), c_gnd], 'GND', 0.6)
# encoder A / B -> D13 / D14 (top)
track([(X0 + 2 * P, 6.0), c_d13], 'ENC_A', 0.3)
track([(X0 + 3 * P, 6.0), (X0 + 3 * P, 7.6), (c_d14[0], 7.6 + P), c_d14], 'ENC_B', 0.3)
# 3V3 -> OLED VCC, I2C straight down
track([c_3v3, (X0, 40.3), (OLED_X + P - 1.3, 40.3), (OLED_X + P, 41.6), (OLED_X + P, OLED_Y)], '+3V3', 0.5)
track([c_d18, (c_d18[0], OLED_Y)], 'SCL', 0.3)
track([c_d19, (c_d19[0], OLED_Y)], 'SDA', 0.3)
# OLED GND -> DevKit GND (bottom), so ground does not depend on the pour alone
c_gnd2 = pin_xy('B', 1)
track([c_gnd2, (c_gnd2[0], 39.0), (OLED_X - 1.2, 39.0), (OLED_X - 1.2, 41.0), (OLED_X, 42.2), (OLED_X, OLED_Y)], 'GND', 0.5, B)
# battery GND -> encoder GND area (bottom), plus the pours
track([(38.5 + P, 6.0), (38.5 + P, 8.0), (42.0, 8.0)], 'GND', 0.6, B)

# ---------------------------------------------------------------- ground pours (both layers), none under the DevKit antenna
ANT = (42.4, Y_TOP - 2.0, W, Y_BOT + 2.5)
def zone(layer):
    z = pcbnew.ZONE(b); z.SetLayer(layer); z.SetNet(net('GND'))
    o = z.Outline(); o.NewOutline()
    for x, y in ((0.0, 0.0), (W, 0.0), (W, H), (0.0, H)): o.Append(V(x, y))
    z.SetLocalClearance(mm(0.3)); z.SetMinThickness(mm(0.25))
    z.SetPadConnection(pcbnew.ZONE_CONNECTION_THERMAL)
    z.SetThermalReliefGap(mm(0.4)); z.SetThermalReliefSpokeWidth(mm(0.5))
    z.SetIslandRemovalMode(pcbnew.ISLAND_REMOVAL_MODE_ALWAYS)
    b.Add(z)
for L in (pcbnew.F_Cu, B): zone(L)
k = pcbnew.ZONE(b); k.SetIsRuleArea(True); k.SetDoNotAllowCopperPour(True); k.SetDoNotAllowTracks(True); k.SetDoNotAllowVias(True)
k.SetDoNotAllowPads(False); k.SetDoNotAllowFootprints(False)
ls = pcbnew.LSET(); ls.AddLayer(pcbnew.F_Cu); ls.AddLayer(B); k.SetLayerSet(ls)
o = k.Outline(); o.NewOutline()
for x, y in ((ANT[0], ANT[1]), (ANT[2], ANT[1]), (ANT[2], ANT[3]), (ANT[0], ANT[3])): o.Append(V(x, y))
k.SetZoneName('ANTENNA_KEEPOUT'); b.Add(k)
# stitching vias
for x, y in [(2.0, 15.0), (2.0, 30.0), (9.0, 22.0), (30.0, 27.0), (38.0, 30.0), (24.0, 20.0), (46.0, 8.0), (34.0, 9.0),
             (12.0, 45.5), (45.0, 42.5), (2.0, 40.5)]:
    via(x, y, 'GND')

# ---------------------------------------------------------------- silkscreen
def text(s, x, y, size=1.0, layer=pcbnew.F_SilkS, angle=0, just=0):
    t = pcbnew.PCB_TEXT(b); t.SetText(s); t.SetPosition(V(x, y)); t.SetLayer(layer)
    t.SetTextSize(pcbnew.VECTOR2I(mm(size), mm(size))); t.SetTextThickness(mm(0.15 * size / 1.0 if size >= 1 else 0.12))
    if angle: t.SetTextAngleDegrees(angle)
    if layer == pcbnew.B_SilkS: t.SetMirrored(True)
    t.SetHorizJustify(just); b.Add(t)
def sline(x1, y1, x2, y2, layer=pcbnew.F_SilkS, w=0.15):
    s = pcbnew.PCB_SHAPE(b); s.SetShape(pcbnew.SHAPE_T_SEGMENT); s.SetStart(V(x1, y1)); s.SetEnd(V(x2, y2))
    s.SetLayer(layer); s.SetWidth(mm(w)); b.Add(s)
# DevKit outline: drawn just outside both pin rows, with the antenna end marked
dx0, dx1 = 0.3, X0 - 5.5 + 51.4
for (a, c) in (((dx0, Y_TOP - 1.4), (dx1, Y_TOP - 1.4)), ((dx0, Y_BOT + 1.4), (dx1, Y_BOT + 1.4)),
               ((dx1, Y_TOP - 1.4), (dx1, Y_BOT + 1.4))):
    sline(*a, *c)
text('ESP32 DevKit V1 (30 pin)', 30.0, 20.5, 1.2)
text('chip side up, USB to the left edge', 30.0, 23.0, 0.9)
text('<- USB', 4.2, 24.7, 1.0, just=-1)
text('ANTENNA', 47.3, 24.7, 0.9, angle=90)
text('VIN', X0, 14.2, 0.8); text('GND', X0 + P, 14.2, 0.8); text('D13', X0 + 2*P, 14.2, 0.8); text('D14', X0 + 4*P - 0.6, 14.2, 0.8)
text('EN', X0 + 14 * P, 14.2, 0.8)
text('3V3', X0, 35.2, 0.8); text('GND', X0 + P, 35.2, 0.8); text('D18', c_d18[0], 35.2, 0.8); text('D19', c_d19[0], 35.2, 0.8)
text('D23', X0 + 14 * P, 35.2, 0.8)
# encoder
for k, s in enumerate(['5V', 'GND', 'A', 'B']): text(s, X0 + k * P, 3.6, 0.8)
text('ENCODER', X0 + 1.5 * P, 1.3, 0.8)
# battery + switch
text('5V', 38.5, 8.7, 0.8); text('GND', 38.5 + P, 8.7, 0.8); text('BATTERY', 39.8, 1.3, 0.8)
text('ON', SWX - 3.35, 8.5, 0.8); text('OFF', SWX + 3.35, 8.5, 0.8); text('POWER', SWX, 1.3, 0.8)
# OLED
for k, s in enumerate(['GND', 'VCC', 'SCK', 'SDA']): text(s, OLED_X + k * P, OLED_Y + 2.2, 0.8)
text('<- OLED wires', OLED_X + 3 * P + 1.6, OLED_Y, 0.9, just=-1)
text('VBT carrier v1', 39.5, 47.6, 0.9)
# back side: wiring summary
BS = pcbnew.B_SilkS
for k, s in enumerate(['VBT carrier v1 - DevKit pinout', 'Encoder A/B: D13/D14 (5V, GND)', 'OLED SCK/SDA: D18/D19 (3V3)',
                       'Battery 5V -> switch -> VIN', 'Firmware env: esp32_carrier']):
    text(s, 25.0, 17.0 + k * 2.4, 1.0, layer=BS)

# ---------------------------------------------------------------- fill, save
os.makedirs(OUT, exist_ok=True)
path = os.path.join(OUT, NAME + '.kicad_pcb')
pcbnew.SaveBoard(path, b)
b = pcbnew.LoadBoard(path)          # the zone filler needs a board loaded from disk
pcbnew.ZONE_FILLER(b).Fill(b.Zones())
pcbnew.SaveBoard(path, b)
print('saved', path)

# ---------------------------------------------------------------- DRC
os.makedirs(os.path.join(OUT, 'docs'), exist_ok=True)
rep = os.path.join(OUT, 'docs', 'drc_report.txt')
pcbnew.WriteDRCReport(pcbnew.LoadBoard(path), rep, pcbnew.EDA_UNITS_MILLIMETRES, True)
print(open(rep).read())
