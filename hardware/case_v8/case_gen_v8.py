# v8 case: square footprint with round corners, encoder inside, 18650 + 20x25 charge/boost module,
# carrier PCB (pcb/carrier) for the DevKit.  Units: mm.  Run: python3 case_gen_v8.py
#
# Parts (all printed flat side down):
#   case_base_v8       body: spool chamber with internal encoder bulkhead, divider, electronics bay
#   encoder_plate_v8   slides into the bulkhead slot, the encoder screws onto it (3x M3, PCD 30)
#   spool_cover_v8     lid over the spool + encoder, 4x M3 screws, cord exit, spring press post
#   bay_cover_v8       click-on lid over the electronics (4 snap arms), OLED window, switch slot
#   cap_v8             big outer lid over both covers and the hook, friction fit
#
# Where each size comes from:
#   Spool, spring cassette (30 x 10), encoder (38 dia, 34 body, 20 boss, 6 shaft, M3 PCD 30),
#   cord exit at (12.7, -14), stopper, hook, spring press post  -> v6 assembly / v5 plate / v6 lid
#   (the whole mechanical side keeps the v6 coordinates: encoder face x = -1.3, axis z = 24.5)
#   Carrier PCB 54 x 49, M3 holes, DevKit rows, SW1, J1-J3 positions -> pcb/carrier/source/make_carrier.py
#   DevKit 52 x 28 x 1, 10 mm pins, 4 mm parts on top, USB-C 1 mm past the edge -> user's measurements
#   Charge/boost module 20 x 25, USB-C on the 20 mm side -> user
#   OLED 27.3 x 27.8, active area 21.744 x 10.864, SS-12D00 body 8.8 x 3.9 x 3.5, lever 1.5 sq -> v7 sources
# ASSUMED, to check on the real parts (each has slack):
#   1x18650 holder 75.4 x 20.9 x 18.4 (wires out of the ends)  -> user's listing photo
#   - module about 5 mm tall including the USB-C, USB-C centred on the 20 mm edge
#   - DevKit header plastic 2.5 mm, so the DevKit PCB sits 2.5 mm above the carrier
#   - SS-12D00 lever 4 mm tall above the body (the knob sleeve is 3.5 mm deep)
#   - encoder cable leaves the back or side of the body: 14.5 mm is left behind the body for it
import numpy as np, trimesh
from manifold3d import Manifold, Mesh, CrossSection, JoinType

OUT = '/mnt/project-files/spool/v8'
V6 = '/mnt/project-files/spool/v6'
FN = 64

WALL, FLOOR, R_OUT = 2.5, 3.0, 8.0
TOP = 47.0                         # top of the walls = underside of both covers
LID_T = 2.5                        # cover plate z 47 .. 49.5
LID_TOP = TOP + LID_T
AX_Z = 24.5                        # spool / encoder axis (v6)
# inner cavity
XR, XF = -50.0, 36.0               # rear inner wall (behind the encoder), front inner wall (past the spring)
YM0, YM1 = -21.0, 21.0             # spool chamber (v5 inner half width 21)
DIV = 2.5
YE0, YE1 = YM1 + DIV, YM1 + DIV + 50.0   # electronics bay 50 wide (carrier 49 + 0.5 each side)
X0, X1, Y0, Y1 = XR - WALL, XF + WALL, YM0 - WALL, YE1 + WALL
YSPLIT = 22.0                      # where the two covers meet (on the wall beside the spool; on the spool cover's edge rib beside the encoder)

# mechanical parts (v6 coordinates)
ENC_D, ENC_X0, ENC_X1 = 38.0, -35.5, -1.3
PLATE_T = 2.6
SPR_D, SPR_X0, SPR_X1 = 30.0, 25.4, 35.4
CORD = (12.7, -14.0)

# carrier PCB: board x -> case x (USB end at the rear wall), board y -> case y (y = 0 edge on the divider)
CB_X0 = XR + 2.0                   # DevKit USB-C tip ends 0.5 mm from the rear wall
CB_Y0 = YE0 + 0.5
CB_L, CB_W, CB_T = 54.0, 49.0, 1.6
CB_TOP = 38.0
CB_Z0 = CB_TOP - CB_T
def cb(x, y): return (CB_X0 + x, CB_Y0 + y)
CB_HOLES = [cb(50.5, 3.5), cb(3.5, 45.5), cb(50.5, 45.5)]
DK_X0, DK_L, DK_W, DK_SP, DK_TOP, DK_PIN = CB_X0 - 0.5, 51.4, 28.4, 2.5, 4.0, 10.0
DK_YC = CB_Y0 + (12.0 + 37.4) / 2
DK_Z0 = CB_TOP + DK_SP                       # DevKit PCB underside
DK_USB_Z = DK_Z0 + 1.0 + 1.65                # USB-C centre
# KCD11 mini rocker in the bay cover (wired to the carrier). User's drawing: flange 14.8 x 10.3, body 13.2 x 9.0,
# body 9.5 deep + terminals (16.5 overall incl. 2.5 rocker above the flange) -> about 14 mm below the cover top.
SW_X, SW_Y = 20.5, YE0 + 6.0                 # middle of the case, beside the OLED on the spool-wall side
SW_CUT = (13.2, 9.0); SW_FLANGE = (14.8, 10.3, 1.0); SW_DEPTH = 14.0; SW_ROCKER = 3.5
SW_PANEL = 1.5                               # cover thinned to 1.5 around the cutout so the clips catch
J1, J2, J3 = cb(38.5, 6.0), cb(5.0 + 1.5 * 2.54, 6.0), cb(20.24 + 1.5 * 2.54, 43.5)

# power
HOLD_L, HOLD_W, HOLD_H = 75.4, 20.9, 18.4     # 1x18650 holder, lies on the floor against the outer wall
HOLD_X0 = (XR + XF) / 2 - HOLD_L / 2  # centred along the outer wall (user)
HOLD_Y0 = YE1 - 1.5 - HOLD_W
BAT_D = 18.6
BAT_Y = HOLD_Y0 + HOLD_W / 2
BAT_Z = FLOOR + 1.2 + BAT_D / 2
MOD_L, MOD_W, MOD_H = 25.0, 20.0, 5.0      # USB-C on the 20 mm side, facing the rear wall
MOD_Y = YE0 + 1.0 + MOD_W / 2
MOD_Z0 = FLOOR + 1.0                         # on two 1 mm ribs
MOD_USB_Z = MOD_Z0 + 1.2 + 1.65

# OLED under the bay cover, past the end of the DevKit
OLED_W, OLED_H, AA_W, AA_H = 27.3, 27.8, 21.744, 10.864
OLED_CX, OLED_CY = (DK_X0 + DK_L + 1.5 + XF) / 2 + 0.3, (YE0 + YE1) / 2 + 1.5   # nudged toward the outer wall for the switch

def box(x0, x1, y0, y1, z0, z1):
    return Manifold.cube((x1 - x0, y1 - y0, z1 - z0)).translate((x0, y0, z0))
def cylz(d, h, x, y, z0): return Manifold.cylinder(h, d / 2, d / 2, FN).translate((x, y, z0))
def cylx(d, x0, x1, y, z): return Manifold.cylinder(x1 - x0, d / 2, d / 2, FN).rotate((0, 90, 0)).translate((x0, y, z))
def cyly(d, y0, y1, x, z): return Manifold.cylinder(y1 - y0, d / 2, d / 2, FN).rotate((-90, 0, 0)).translate((x, y0, z))
def rrect(x0, x1, y0, y1, r, z0, z1):
    cs = CrossSection.square((x1 - x0 - 2 * r, y1 - y0 - 2 * r)).translate((x0 + r, y0 + r)).offset(r, JoinType.Round, circular_segments=FN)
    return cs.extrude(z1 - z0).translate((0, 0, z0))
def hull(pts): return Manifold.hull_points(pts)
def load(p):
    t = trimesh.load(p)
    return Manifold(Mesh(vert_properties=np.asarray(t.vertices, np.float32), tri_verts=np.asarray(t.faces, np.uint32)))

OUTER = lambda z0, z1: rrect(X0, X1, Y0, Y1, R_OUT, z0, z1)
R_IN = 3.0                          # tighter than R_OUT - WALL so the carrier corner fits
INNER = lambda z0, z1: rrect(XR, XF, YM0, YE1, R_IN, z0, z1)

# snap arms on the bay cover: x centres, on the divider side and the outer wall side
# bay cover hold-down (snaps came off too easily, user picked hook tabs + 1 screw):
# 3 tabs on the spool-side edge hook into slots (spool cover edge rib beside the encoder, spool wall beside the spool),
# then the cover swings down and is held by two M3 x 8 self-tappers in identical hanging posts (front-outer and rear-outer corners).
TAB_X = (-27.0, 7.5, 32.5)
TAB_W, TAB_FINGER, TAB_Z0 = 6.0, 1.6, TOP - 2.6       # finger 1.6 thick, hangs to z 44.4
TONGUE = (TOP - 2.4, TOP - 1.2, 1.2)                  # tongue z0, z1, reach into the slot
SLOT = (TOP - 2.6, TOP - 0.8, 1.5)                    # slot z0, z1, depth (0.2 / 0.4 mm play around the tongue)
BAY_POST = (XF - 3.5, YE1 - 3.5)
BAY_POST2 = (XR + 3.5, YE1 - 3.5)    # rear-outer corner, hangs above the carrier corner (user asked for a 2nd screw)
POST2_Z0 = CB_TOP + 1.5              # 1.5 mm over the carrier; M3 x 8 self-tapper
def tab_face(x): return YSPLIT if x < -3.8 else YE0
POSTS = [(XR + 3.5, YM0 + 3.5), (XR + 3.5, YM1 - 3.5), (33.0, -18.0), (33.0, 18.0)]

def base():
    b = OUTER(0, TOP) - INNER(FLOOR, TOP + 1)
    # spool cover screw posts (6.5 mm, M3 self-tap pilot 2.8 x 10.5), tied to the walls
    for (px, py) in POSTS:
        wx = X0 if px < 0 else X1
        wy = YM0 - 1 if py < 0 else YM1 + 1
        p = cylz(6.5, TOP - FLOOR + 0.1, px, py, FLOOR - 0.1) + box(min(px, wx), max(px, wx), py - 2.0, py + 2.0, FLOOR - 0.1, TOP) \
            + (box(px - 2.0, px + 2.0, min(py, wy), max(py, wy), FLOOR - 0.1, TOP) if (py < 0 or px > 0) else box(0, 0.01, 0, 0.01, 0, 0.01))
        if px > 0:  # front posts: keep them clear of the spring cassette
            p -= cylx(SPR_D + 1.0, SPR_X0 - 0.5, SPR_X1 + 0.6, 0, AX_Z)
        b += p ^ OUTER(0, TOP)
        b -= cylz(2.8, 10.5, px, py, TOP - 10)   # M3 self-tap; 2.5 printed too tight (user)
    # encoder bulkhead: slot for the plate (wall ribs + floor ribs, 3.0 mm gap for the 2.6 plate)
    for sx in ((-PLATE_T / 2 - 0.2 - 1.6, -PLATE_T / 2 - 0.2), (PLATE_T / 2 + 0.2, PLATE_T / 2 + 0.2 + 1.6)):
        b += box(sx[0], sx[1], YM0 - 0.1, YM0 + 1.5, FLOOR - 0.1, TOP)
        b += box(sx[0], sx[1], YM0, YM1, FLOOR - 0.1, FLOOR + 1.5)
    # wall between the spool room and the electronics, from the encoder plate to the front wall
    # (the encoder side stays open to the electronics, as asked)
    DIV_X0 = -PLATE_T / 2 - 1.8
    b += box(DIV_X0, XF + 0.1, YM1, YE0, FLOOR - 0.1, TOP)
    # +y end of the plate slot: pillar
    b += box(-PLATE_T / 2 - 1.8, PLATE_T / 2 + 1.8, YM1 - 1.5, YM1 + 2.8, FLOOR - 0.1, TOP) \
        - box(-PLATE_T / 2 - 0.2, PLATE_T / 2 + 0.2, YM1 - 2, YM1 + 0.3, FLOOR, TOP + 1)
    # encoder saddles under the body
    for x in (-31.0, -9.0):
        b += box(x - 2.0, x + 2.0, -14.0, 14.0, FLOOR - 0.1, 13.0) - cylx(ENC_D + 0.6, x - 3, x + 3, 0, AX_Z)
    # spring cassette cradle (bottom half), the cover's press post holds the top
    b += box(SPR_X0 + 0.2, XF + 0.1, -17.0, 17.0, FLOOR - 0.1, AX_Z) - cylx(SPR_D + 0.5, SPR_X0, XF + 1, 0, AX_Z)
    # 18650 holder pocket: rail on the inner side, stops at both ends, 0.4 clearance
    b += box(HOLD_X0 + 8, HOLD_X0 + HOLD_L - 8, HOLD_Y0 - 0.4 - 1.6, HOLD_Y0 - 0.4, FLOOR - 0.1, FLOOR + 4.0)
    b += box(HOLD_X0 + HOLD_L + 0.4, HOLD_X0 + HOLD_L + 2.0, BAT_Y - 4, BAT_Y + 4, FLOOR - 0.1, FLOOR + 4.0)
    b += box(HOLD_X0 - 2.0, HOLD_X0 - 0.4, BAT_Y - 4, BAT_Y + 4, FLOOR - 0.1, FLOOR + 4.0)   # rear stop (holder centred)
    # module rests on two 1 mm ribs
    for x in (XR + 4.0, XR + MOD_L - 3.0):
        b += box(x - 1.0, x + 1.0, MOD_Y - MOD_W / 2, MOD_Y + MOD_W / 2, FLOOR - 0.1, MOD_Z0)
    # rear wall: charge port (low)
    b -= box(X0 - 1, XR + 1, MOD_Y - 6.5, MOD_Y + 6.5, MOD_USB_Z - 3.75, MOD_USB_Z + 3.75)
    # (no DevKit USB-C opening: removed at the user's request)
    # tab slots in the spool wall's electronics face
    for x in TAB_X:
        if tab_face(x) == YE0:
            b -= box(x - TAB_W / 2 - 0.4, x + TAB_W / 2 + 0.4, YE0 - SLOT[2], YE0 + 0.1, SLOT[0], SLOT[1])
    # bay cover screw posts, front-outer and rear-outer corners, identical (user: uniform height):
    # hang from the outer wall and the end wall, flat underside 1.5 mm above the carrier, pilot 2.8 for M3 x 8
    for (qx, qy) in (BAY_POST, BAY_POST2):
        q = cylz(6.5, TOP - POST2_Z0, qx, qy, POST2_Z0) + box(qx - 2, qx + 2, qy, Y1, POST2_Z0, TOP) \
            + (box(X0, qx, qy - 2, qy + 2, POST2_Z0, TOP) if qx < 0 else box(qx, X1, qy - 2, qy + 2, POST2_Z0, TOP))
        b += q ^ OUTER(0, TOP)
        b -= cylz(2.8, TOP - POST2_Z0 - 0.6, qx, qy, POST2_Z0 + 0.6)
    return b

def encoder_plate():
    w, h = (YM1 - YM0) - 0.4, TOP - FLOOR - 0.3
    p = box(-PLATE_T / 2, PLATE_T / 2, -w / 2, w / 2, FLOOR, FLOOR + h)
    p -= cylx(22.0, -5, 5, 0, AX_Z)
    for a in (30, 90, 150, 210, 270, 330):        # 6 slots: encoder can be clocked every 60 deg
        r0, r1 = 14.2, 15.8
        ca, sa = np.cos(np.radians(a)), np.sin(np.radians(a))
        p -= hull([(x, r * ca + dy, AX_Z + r * sa + dz) for x in (-3, 3) for r in (r0, r1)
                   for dy, dz in ((1.7 * np.cos(t), 1.7 * np.sin(t)) for t in np.linspace(0, 2 * np.pi, 16, endpoint=False))])
    p -= box(-3, 3, -6, 6, FLOOR + h - 4, FLOOR + h + 1)    # finger notch to pull it out
    return p

def spool_cover():
    c = (OUTER(TOP, LID_TOP) ^ box(X0 - 1, X1 + 1, Y0 - 1, YSPLIT, TOP - 1, LID_TOP + 1))
    for (px, py) in POSTS:
        c -= cylz(3.6, LID_T + 2, px, py, TOP - 1)
        c -= cylz(6.6, 1.2, px, py, LID_TOP - 1.0)
    qx, qy = BAY_POST2
    c -= cylz(3.6, LID_T + 2, qx, qy, TOP - 1)
    c -= cylz(6.6, 1.2, qx, qy, LID_TOP - 1.0)
    cx, cy = CORD
    c -= cylz(3.0, LID_T + 2, cx, cy, TOP - 1)
    # raised cord exit like v6: 16 mm boss, 3 mm tall, 45 deg funnel (stopper seat) from the 3 mm hole
    c += cylz(16.0, 3.0, cx, cy, LID_TOP - 0.01)
    c -= Manifold.cylinder(3.51, 1.5, 5.01, FN).translate((cx, cy, LID_TOP - 0.5))
    c -= Manifold.cylinder(1.0, 2.5, 1.5, FN).translate((cx, cy, TOP - 0.01))         # bottom chamfer
    c += box(26.4, 34.4, -4.0, 4.0, AX_Z + SPR_D / 2 + 0.3, TOP + 0.1)   # spring press post (v6)
    c += box(-30.0, -8.0, -3.0, 3.0, AX_Z + ENC_D / 2 + 0.3, TOP + 0.1)              # encoder hold-down rib
    # edge rib along the split (beside the encoder): stiffens the edge, takes a bay cover tab, short ledges carry the cover edge
    rib_z0 = TOP - 8.0
    for xa, xb in ((XR + 7.0, -3.8),):
        c += box(xa, xb, YSPLIT - 3.0, YSPLIT, rib_z0, TOP + 0.1)
    for x in TAB_X:
        if tab_face(x) == YSPLIT:
            c -= box(x - TAB_W / 2 - 0.4, x + TAB_W / 2 + 0.4, YSPLIT - SLOT[2], YSPLIT + 0.1, SLOT[0], SLOT[1])
    edges = [XR + 7.0] + sum([[x - TAB_W / 2 - 1.0, x + TAB_W / 2 + 1.0] for x in TAB_X if x < -3.8], []) + [30.0]
    for xa, xb in zip(edges[0::2], edges[1::2]):
        for xa2, xb2 in ((xa, min(xb, -3.8)),):
            if xb2 - xa2 > 2: c += box(xa2, xb2, YSPLIT - 0.1, YSPLIT + 2.2, TOP - 1.2, TOP)
    return c

def bay_cover():
    c = (OUTER(TOP, LID_TOP) ^ box(X0 - 1, X1 + 1, YSPLIT + 0.2, Y1 + 1, TOP - 1, LID_TOP + 1))
    # locating lip on the front wall side (stops short of the screw post)
    c += box(XF - 1.4, XF - 0.2, YE0 + 6, YE1 - 8.5, TOP - 3, TOP + 0.1)
    # hook tabs: finger down beside the wall, tongue into its slot
    for x in TAB_X:
        f = tab_face(x)
        c += box(x - TAB_W / 2, x + TAB_W / 2, f + 0.15, f + 0.15 + TAB_FINGER, TAB_Z0, TOP + 0.1)
        c += box(x - TAB_W / 2, x + TAB_W / 2, f - TONGUE[2], f + 0.2, TONGUE[0], TONGUE[1])
    # screw holes over the two corner posts
    px, py = BAY_POST
    c -= cylz(3.6, LID_T + 2, px, py, TOP - 1)
    c -= cylz(6.6, 1.2, px, py, LID_TOP - 1.0)
    qx, qy = BAY_POST2
    c -= cylz(3.6, LID_T + 2, qx, qy, TOP - 1)
    c -= cylz(6.6, 1.2, qx, qy, LID_TOP - 1.0)
    # OLED pocket frame + window (v7 style)
    ow, oh = OLED_W + 0.6, OLED_H + 0.6
    c += box(OLED_CX - ow / 2 - 1.2, OLED_CX + ow / 2 + 1.2, OLED_CY - oh / 2 - 1.2, OLED_CY + oh / 2 + 1.2, TOP - 2, TOP + 0.01) \
        - box(OLED_CX - ow / 2, OLED_CX + ow / 2, OLED_CY - oh / 2, OLED_CY + oh / 2, TOP - 3, TOP + 0.02)
    ww, wh = AA_W + 1.8, AA_H + 3.0
    c -= box(OLED_CX - ww / 2, OLED_CX + ww / 2, OLED_CY - wh / 2, OLED_CY + wh / 2, TOP - 1, LID_TOP + 1)
    # KCD11 rocker: cutout through, cover thinned from below to SW_PANEL so the snap clips catch
    c -= box(SW_X - SW_CUT[0] / 2, SW_X + SW_CUT[0] / 2, SW_Y - SW_CUT[1] / 2, SW_Y + SW_CUT[1] / 2, TOP - 1, LID_TOP + 1)
    c -= box(SW_X - 8.5, SW_X + 8.5, SW_Y - 4.75, SW_Y + 4.75, TOP - 1, LID_TOP - SW_PANEL)
    return c

CAP_CLR, CAP_T, CAP_SKIRT = 0.3, 2.0, 11.0
STOP_DZ = LID_TOP - 56.0             # v6 plate top was 56 with the same boss: stopper keeps its seat
HOOK_TOP = 63.5 + STOP_DZ + 19.0     # hook standing on the stopper (taller than the cap room: the cap tips it over)
CAP_GAP = 20.0                        # user: cap roof 20 mm above the cover top
CAP_IN_TOP = LID_TOP + CAP_GAP

def cap():
    o = rrect(X0 - CAP_CLR - CAP_T, X1 + CAP_CLR + CAP_T, Y0 - CAP_CLR - CAP_T, Y1 + CAP_CLR + CAP_T, R_OUT + CAP_CLR + CAP_T,
              LID_TOP - CAP_SKIRT, CAP_IN_TOP + CAP_T)
    i = rrect(X0 - CAP_CLR, X1 + CAP_CLR, Y0 - CAP_CLR, Y1 + CAP_CLR, R_OUT + CAP_CLR, LID_TOP - CAP_SKIRT - 1, CAP_IN_TOP)
    c = o - i
    # friction ribs, 2 per side, 0.45 into the clearance (0.15 interference)
    zr0, zr1 = LID_TOP - CAP_SKIRT, LID_TOP - CAP_SKIRT + 8.0
    for x in (X0 + 25, X1 - 25):
        for y, s in ((Y0 - CAP_CLR, 1), (Y1 + CAP_CLR, -1)):
            c += box(x - 0.8, x + 0.8, *sorted((y - s * 0.5, y + s * 0.45)), zr0, zr1)
    for y in (Y0 + 25, Y1 - 25):
        for x, s in ((X0 - CAP_CLR, 1), (X1 + CAP_CLR, -1)):
            c += box(*sorted((x - s * 0.5, x + s * 0.45)), y - 0.8, y + 0.8, zr0, zr1)
    # stop ribs: from the roof down to the cover top, 3 mm over the cover rim, so the cap can't go lower
    for x in (-25.0, 0.0):
        for y, s in ((Y0 - CAP_CLR, 1), (Y1 + CAP_CLR, -1)):
            c += box(x - 3, x + 3, *sorted((y - s * 0.5, y + s * (CAP_CLR + 3.0))), LID_TOP, CAP_IN_TOP + 0.1)
    for y in (0.0, 50.0):
        for x, s in ((X0 - CAP_CLR, 1), (X1 + CAP_CLR, -1)):
            c += box(*sorted((x - s * 0.5, x + s * (CAP_CLR + 3.0))), y - 3, y + 3, LID_TOP, CAP_IN_TOP + 0.1)
    return c

def dummies():
    d = {}
    # carrier + DevKit
    car = box(CB_X0, CB_X0 + CB_L, CB_Y0, CB_Y0 + CB_W, CB_Z0, CB_TOP)
    for (hx, hy) in CB_HOLES: car -= cylz(3.2, 5, hx, hy, CB_Z0 - 1)
    d['carrier'] = car
    dk = box(DK_X0, DK_X0 + DK_L, DK_YC - DK_W / 2, DK_YC + DK_W / 2, DK_Z0, DK_Z0 + 1.0) \
        + box(DK_X0 + 2, DK_X0 + DK_L - 6, DK_YC - DK_W / 2 + 4, DK_YC + DK_W / 2 - 4, DK_Z0 + 1, DK_Z0 + 1 + DK_TOP) \
        + box(DK_X0 - 1.0, DK_X0 + 6.5, DK_YC - 4.5, DK_YC + 4.5, DK_Z0 + 1, DK_Z0 + 1 + 3.3)
    for row in (12.0, 37.4):
        y = CB_Y0 + row
        dk += box(CB_X0 + 5 - 1.27, CB_X0 + 5 + 14 * 2.54 + 1.27, y - 1.27, y + 1.27, CB_TOP, DK_Z0)          # header plastic
        dk += box(CB_X0 + 5 - 0.4, CB_X0 + 5 + 14 * 2.54 + 0.4, y - 0.4, y + 0.4, DK_Z0 - DK_PIN, CB_Z0)      # pin tails
    d['devkit'] = dk
    d['switch'] = box(SW_X - SW_CUT[0] / 2 + 0.2, SW_X + SW_CUT[0] / 2 - 0.2, SW_Y - SW_CUT[1] / 2 + 0.2, SW_Y + SW_CUT[1] / 2 - 0.2,
                      LID_TOP - SW_DEPTH, LID_TOP) \
        + box(SW_X - SW_FLANGE[0] / 2, SW_X + SW_FLANGE[0] / 2, SW_Y - SW_FLANGE[1] / 2, SW_Y + SW_FLANGE[1] / 2, LID_TOP, LID_TOP + SW_FLANGE[2]) \
        + box(SW_X - 5.5, SW_X + 5.5, SW_Y - 3.5, SW_Y + 3.5, LID_TOP + SW_FLANGE[2], LID_TOP + SW_ROCKER)
    d['battery'] = (box(HOLD_X0, HOLD_X0 + HOLD_L, HOLD_Y0, HOLD_Y0 + HOLD_W, FLOOR, FLOOR + HOLD_H)
                    - box(HOLD_X0 + 1.5, HOLD_X0 + HOLD_L - 1.5, HOLD_Y0 + 1.2, HOLD_Y0 + HOLD_W - 1.2, FLOOR + 1.2, FLOOR + HOLD_H + 1)) \
        + cylx(BAT_D, HOLD_X0 + 5.0, HOLD_X0 + 5.0 + 65.0, BAT_Y, BAT_Z)
    d['module'] = box(XR + 0.5, XR + 0.5 + MOD_L, MOD_Y - MOD_W / 2, MOD_Y + MOD_W / 2, MOD_Z0, MOD_Z0 + 1.2) \
        + box(XR + 0.5 - 0.5, XR + 0.5 + 7.3, MOD_Y - 4.5, MOD_Y + 4.5, MOD_Z0 + 1.2, MOD_Z0 + 1.2 + 3.3) \
        + box(XR + 10, XR + 22, MOD_Y - 6, MOD_Y + 6, MOD_Z0 + 1.2, MOD_Z0 + MOD_H)
    d['oled'] = box(OLED_CX - OLED_W / 2, OLED_CX + OLED_W / 2, OLED_CY - OLED_H / 2, OLED_CY + OLED_H / 2, TOP - 3.0, TOP - 0.05) \
        + box(OLED_CX - 5.1, OLED_CX + 5.1, OLED_CY + OLED_H / 2 - 2.5, OLED_CY + OLED_H / 2 - 0.5, TOP - 13, TOP - 3)
    return d

def tm(m):
    mm = m.to_mesh(); return trimesh.Trimesh(mm.vert_properties[:, :3], mm.tri_verts)

def v6_parts():
    s = trimesh.load(f'{V6}/assembly_v6.glb')
    out = {}
    for n in ('encoder', 'spool', 'spring', 'screws', 'stopper', 'hook'):
        T, g = s.graph[n]; m = s.geometry[g].copy(); m.apply_transform(T)
        if n == 'stopper': m.apply_translation((0, 0, STOP_DZ))
        if n == 'hook': m.apply_translation((0, 0, 63.5 + STOP_DZ - m.bounds[0, 2]))
        out[n] = m
    return out

def to_manifold(t):
    return Manifold(Mesh(vert_properties=np.asarray(t.vertices, np.float32), tri_verts=np.asarray(t.faces, np.uint32)))

if __name__ == '__main__':
    parts = {'case_base': base(), 'encoder_plate': encoder_plate(), 'spool_cover': spool_cover(),
             'bay_cover': bay_cover(), 'cap': cap()}
    for n, m in parts.items():
        t = tm(m)
        t.export(f'{OUT}/{n}_v8.stl')
        print(f'{n:14s} watertight={t.is_watertight} bounds={np.round(t.bounds, 2).tolist()} vol={t.volume / 1000:.1f} cm3')
    d = dummies()
    v6 = v6_parts()
    mech = {}
    for n in ('encoder', 'spool', 'spring', 'screws', 'stopper', 'hook'):
        try:
            mech[n] = to_manifold(v6[n])
        except Exception as e:
            mech[n] = to_manifold(v6[n].convex_hull)
    allp = {**d, **mech}
    print('\ninterference (mm3) of each part with the printed parts:')
    for n, m in allp.items():
        row = []
        for pn in ('case_base', 'encoder_plate', 'spool_cover', 'bay_cover', 'cap'):
            v = (m ^ parts[pn]).volume()
            if v > 0.01: row.append(f'{pn}={v:.2f}')
        print(f'  {n:9s}', ', '.join(row) or 'clear')
    ns = list(allp)
    for i in range(len(ns)):
        for j in range(i + 1, len(ns)):
            v = (allp[ns[i]] ^ allp[ns[j]]).volume()
            if v > 0.01: print('  overlap', ns[i], ns[j], round(v, 2))
    print('printed vs printed:')
    pn = list(parts)
    for i in range(len(pn)):
        for j in range(i + 1, len(pn)):
            v = (parts[pn[i]] ^ parts[pn[j]]).volume()
            if v > 0.01: print('  overlap', pn[i], pn[j], round(v, 2))
    print(f'\nouter footprint {X1 - X0:.1f} x {Y1 - Y0:.1f}, height {LID_TOP:.1f} (covers on), {CAP_IN_TOP + CAP_T:.1f} with cap')
    print(f'pin tails end z={DK_Z0 - DK_PIN:.1f}, holder top z={FLOOR + HOLD_H:.1f}; DevKit top z={DK_Z0 + 1 + DK_TOP:.1f}, cover underside {TOP}')
    print(f'OLED x {OLED_CX - OLED_W / 2:.2f}..{OLED_CX + OLED_W / 2:.2f}, DevKit ends x {DK_X0 + DK_L:.2f}, front wall {XF}')

    cols = {'case_base': [140, 140, 150, 255], 'encoder_plate': [90, 90, 100, 255], 'spool_cover': [200, 200, 205, 255],
            'bay_cover': [225, 225, 230, 140], 'cap': [80, 140, 200, 70], 'switch_knob': [230, 120, 30, 255],
            'carrier': [20, 110, 50, 255], 'devkit': [30, 70, 180, 255], 'switch': [200, 60, 60, 255], 'battery': [210, 160, 40, 255],
            'module': [40, 40, 40, 255], 'oled': [20, 160, 200, 255], 'encoder': [60, 60, 60, 255], 'spool': [230, 230, 240, 255],
            'spring': [160, 120, 80, 255], 'screws': [180, 180, 180, 255], 'stopper': [220, 60, 60, 255], 'hook': [240, 200, 40, 255]}
    sc = trimesh.Scene()
    for n, m in {**parts, **d}.items():
        t = tm(m); t.visual.face_colors = cols[n]; sc.add_geometry(t, node_name=n, geom_name=n)
    for n, t in v6.items():
        t = t.copy(); t.visual = trimesh.visual.ColorVisuals(t, face_colors=cols[n]); sc.add_geometry(t, node_name=n, geom_name=n)
    sc.export(f'{OUT}/assembly_v8.glb')
    print('saved')
