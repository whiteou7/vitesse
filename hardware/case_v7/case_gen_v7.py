# v7 case for the ESP32 DevKit build.
# Keeps the v5 mechanical half of the base (encoder plate slot, spool chamber, spring cradle,
# divider: x <= 39) and the v6 lid over it (cord exit, stopper seat, spring press post).
# Only the electronics bay and the lid above it are new.  Units: mm.
#
# Where each size comes from:
#   DevKit 52 x 28 x 1, 10 mm pins down, 4 mm parts on top, USB-C 1 mm past the edge,
#   3 mm corner holes                                   -> user's caliper measurements
#   LiPo 503450: 50 x 34 x 5                            -> Shopee listing title (5x34x50mm)
#   Charge/boost module 25 x 20                         -> thingbits.in listing of the same module type
#   SS-12D00: body 8.8 x 3.9 x 3.5, lever 1.5 sq, 2 mm travel -> Sofng SS-12D00 datasheet (LCSC)
#   6x6 tact switch, 10 mm total height                 -> Shopee listing title (6x6x10mm)
#   OLED module 27.3 x 27.8, active area 21.744 x 10.864 -> lckfb wiki / DM-OLED096 panel datasheet
#   Case wall/floor/height, posts, encoder cable hole   -> case_base_v5.stl
# ASSUMED, to check on the real parts (each has slack built in):
#   - DevKit hole centres 2.0 mm from both edges (3 mm hole, 0.5 mm edge->hole edge)
#   - DevKit USB-C centred on the board width; module USB-C centred on its 20 mm edge
#   - OLED glass centred on the module PCB (window has +-1.5 mm slack)
#   - module thickness (PCB + USB-C) about 4.2, only used for the opening height
import numpy as np, trimesh
from manifold3d import Manifold, Mesh

SRC = '/mnt/project-files/spool'
OUT = '/mnt/project-files/spool/v7'
FN = 64

WALL, FLOOR, H, HW = 3.0, 3.0, 53.0, 21.0      # from case_base_v5.stl; HW = inner half width
DIV_X1 = 39.0                                   # bay side of the v5 divider
LID_T = 3.0                                     # lid plate z 53..56 (lid_v6.stl)

DK_L, DK_W, DK_T, DK_TOP, DK_PINS, DK_USB_OUT = 52.0, 28.0, 1.0, 4.0, 10.0, 1.0
DK_HOLE_D, DK_HOLE_IN = 3.0, 2.0
BAT_L, BAT_W, BAT_T = 50.0, 34.0, 5.0
MOD_L, MOD_W = 25.0, 20.0
SW_BODY = (8.8, 3.9, 3.5); SW_LEVER, SW_TRAVEL = 1.5, 2.0
BTN = 6.0; BTN_H = 10.0
OLED_W, OLED_H, AA_W, AA_H = 27.3, 27.8, 21.744, 10.864

XE = 93.0                    # inner face of the new end wall
X1 = XE + WALL
DK_X0 = XE - 0.5 - DK_L      # PCB edge 0.5 mm from the wall, USB-C pokes 0.5 mm into the opening
DK_Z0 = 35.0                 # underside of the DevKit PCB (raised: 12 mm Dupont plugs, user measured)
BAT_X0 = DIV_X1 + 1.0
MOD_X0 = XE - MOD_L
MOD_Z0 = FLOOR + BAT_T + 0.5
OLED_CX, OLED_CY = 64.0, 20.4 - OLED_H / 2 - 0.3
POST = 5.0; POST_C = (XE - POST / 2, HW - POST / 2)
SW_X, SW_Z = 52.0, 45.0
BTN_XY = (84.0, -11.0)

def box(x0, x1, y0, y1, z0, z1):
    return Manifold.cube((x1 - x0, y1 - y0, z1 - z0)).translate((x0, y0, z0))
def cylz(d, h, x, y, z0): return Manifold.cylinder(h, d / 2, d / 2, FN).translate((x, y, z0))
def cyly(d, y0, y1, x, z): return Manifold.cylinder(y1 - y0, d / 2, d / 2, FN).rotate((-90, 0, 0)).translate((x, y0, z))
def load(p):
    t = trimesh.load(p)
    return Manifold(Mesh(vert_properties=np.asarray(t.vertices, np.float32), tri_verts=np.asarray(t.faces, np.uint32)))
def hull(pts): return Manifold.hull_points(pts)

def base():
    mech = load(f'{SRC}/v5/case_base_v5.stl') ^ box(-10, DIV_X1, -40, 40, -1, 80)
    b = mech + (box(DIV_X1 - 0.01, X1, -HW - WALL, HW + WALL, 0, H) - box(DIV_X1 - 1, XE, -HW, HW, FLOOR, H + 1))
    # lid screw posts, hanging from the corner above the battery, 45 deg wedge underneath
    for sy in (1, -1):
        cx, cy = POST_C[0], sy * POST_C[1]
        y0, y1 = cy - POST / 2, cy + POST / 2
        b += box(cx - POST / 2, XE + 0.01, y0, y1, 14, H)
        b += hull([(XE, y0, 14), (XE, y1, 14), (cx - POST / 2, y0, 14), (cx - POST / 2, y1, 14), (XE, y0, 14 - POST), (XE, y1, 14 - POST)])
        b -= cylz(2.6, 12, cx, cy, H - 11)
    # DevKit: 4 brackets from the side walls to the corner holes, 2.6 mm pin into each 3 mm hole
    for hx in (DK_X0 + DK_HOLE_IN, DK_X0 + DK_L - DK_HOLE_IN):
        for sy in (1, -1):
            hy = sy * (DK_W / 2 - DK_HOLE_IN)
            y_in, y_wall = hy - sy * 3.0, sy * HW
            ya, yb = sorted((y_in, y_wall + sy * 0.01))
            d = abs(y_wall - y_in)
            b += box(hx - 3, hx + 3, ya, yb, DK_Z0 - 3, DK_Z0)
            b += hull([(hx - 3, y_wall, DK_Z0 - 3), (hx + 3, y_wall, DK_Z0 - 3), (hx - 3, y_in, DK_Z0 - 3), (hx + 3, y_in, DK_Z0 - 3),
                       (hx - 3, y_wall, DK_Z0 - 3 - d), (hx + 3, y_wall, DK_Z0 - 3 - d)])
            b += cylz(2.6, 2.0, hx, hy, DK_Z0 - 0.01)
    # end wall: module USB-C (low) and DevKit USB-C (high), 13 x 7.5 each
    for zc in (MOD_Z0 + 2.6, DK_Z0 + DK_T + 1.7):
        b -= box(XE - 1, X1 + 1, -6.5, 6.5, zc - 3.75, zc + 3.75)
    # slide switch lever slot on the y+ wall (lever + travel + 0.6) x 2.1; glue the body inside
    sl = SW_LEVER + SW_TRAVEL + 0.6
    b -= box(SW_X - sl / 2, SW_X + sl / 2, HW - 1, HW + WALL + 1, SW_Z - 1.05, SW_Z + 1.05)
    # encoder cable in on the y- wall (same size and place as v5)
    b -= cyly(6, -HW - WALL - 1, -HW + 1, DIV_X1 + 5, 24.5)
    return b

def lid():
    l = load(f'{SRC}/v6/lid_v6.stl') ^ box(-10, DIV_X1, -40, 40, 0, 80)
    l += box(DIV_X1 - 0.01, X1, -HW - WALL, HW + WALL, H, H + LID_T)
    for sy in (1, -1):
        l -= cylz(3.4, LID_T + 2, POST_C[0], sy * POST_C[1], H - 1)
    ow, oh = OLED_W + 0.6, OLED_H + 0.6
    l += box(OLED_CX - ow / 2 - 1.2, OLED_CX + ow / 2 + 1.2, OLED_CY - oh / 2 - 1.2, OLED_CY + oh / 2 + 0.3, H - 2, H + 0.01) \
        - box(OLED_CX - ow / 2, OLED_CX + ow / 2, OLED_CY - oh / 2, OLED_CY + oh / 2, H - 3, H + 0.02)
    ww, wh = AA_W + 1.8, AA_H + 3.0
    l -= box(OLED_CX - ww / 2, OLED_CX + ww / 2, OLED_CY - wh / 2, OLED_CY + wh / 2, H - 1, H + LID_T + 1)
    bx, by = BTN_XY
    l += box(bx - BTN / 2 - 1.4, bx + BTN / 2 + 1.4, by - BTN / 2 - 1.4, by + BTN / 2 + 1.4, H - 2, H + 0.01) \
        - box(bx - BTN / 2 - 0.2, bx + BTN / 2 + 0.2, by - BTN / 2 - 0.2, by + BTN / 2 + 0.2, H - 3, H + 0.02)
    l -= cylz(4.2, LID_T + 4, bx, by, H - 2)
    return l

def dummies():
    d = {}
    dk = box(DK_X0, DK_X0 + DK_L, -DK_W / 2, DK_W / 2, DK_Z0, DK_Z0 + DK_T) \
        + box(DK_X0 + 2, DK_X0 + DK_L - 6, -DK_W / 2 + 4, DK_W / 2 - 4, DK_Z0 + DK_T, DK_Z0 + DK_T + DK_TOP) \
        + box(XE - 7.5, XE - 0.5 + DK_USB_OUT, -4.5, 4.5, DK_Z0 + DK_T, DK_Z0 + DK_T + 3.3)
    for sy in (1, -1):
        y = sy * (DK_W / 2 - 1.27)
        dk += box(DK_X0 + DK_L / 2 - 19, DK_X0 + DK_L / 2 + 19, y - 1.27, y + 1.27, DK_Z0 - DK_PINS, DK_Z0)
    for hx in (DK_X0 + DK_HOLE_IN, DK_X0 + DK_L - DK_HOLE_IN):
        for sy in (1, -1):
            dk -= cylz(DK_HOLE_D, 20, hx, sy * (DK_W / 2 - DK_HOLE_IN), DK_Z0 - 10)
    d['devkit'] = dk
    d['battery'] = box(BAT_X0, BAT_X0 + BAT_L, -BAT_W / 2, BAT_W / 2, FLOOR, FLOOR + BAT_T)
    d['module'] = box(MOD_X0, XE, -MOD_W / 2, MOD_W / 2, MOD_Z0, MOD_Z0 + 1.0) + box(XE - 7.3, XE, -4.5, 4.5, MOD_Z0 + 1, MOD_Z0 + 4.2)
    d['oled'] = box(OLED_CX - OLED_W / 2, OLED_CX + OLED_W / 2, OLED_CY - OLED_H / 2, OLED_CY + OLED_H / 2, H - 3.0, H - 0.05) \
        + box(OLED_CX - 5.1, OLED_CX + 5.1, OLED_CY + OLED_H / 2 - 2.5, OLED_CY + OLED_H / 2 - 0.5, H - 13, H - 3)
    d['switch'] = box(SW_X - SW_BODY[0] / 2, SW_X + SW_BODY[0] / 2, HW - SW_BODY[2], HW, SW_Z - SW_BODY[1] / 2, SW_Z + SW_BODY[1] / 2) \
        + box(SW_X - SW_LEVER / 2, SW_X + SW_LEVER / 2, HW - 0.01, HW + WALL + 1, SW_Z - 0.75, SW_Z + 0.75)
    bx, by = BTN_XY
    d['button'] = box(bx - 3, bx + 3, by - 3, by + 3, H - 3.5, H) + cylz(3.5, BTN_H - 3.5, bx, by, H)
    return d

def tm(m):
    mm = m.to_mesh(); return trimesh.Trimesh(mm.vert_properties[:, :3], mm.tri_verts)

if __name__ == '__main__':
    b, l, d = base(), lid(), dummies()
    tb, tl = tm(b), tm(l)
    tb.export(f'{OUT}/case_base_v7.stl'); tl.export(f'{OUT}/lid_v7.stl')
    print('base', tb.is_watertight, np.round(tb.bounds, 2).tolist(), round(tb.volume / 1000, 1), 'cm3')
    print('lid ', tl.is_watertight, np.round(tl.bounds, 2).tolist(), round(tl.volume / 1000, 1), 'cm3')
    for n in d:
        print(f'{n:8s} vs base {(d[n] ^ b).volume():8.2f}  vs lid {(d[n] ^ l).volume():8.2f} mm3')
    ns = list(d)
    for i in range(len(ns)):
        for j in range(i + 1, len(ns)):
            v = (d[ns[i]] ^ d[ns[j]]).volume()
            if v > 0.01: print('  overlap', ns[i], ns[j], round(v, 2))
    print('PCB underside to battery top:', DK_Z0 - FLOOR - BAT_T, 'mm; to module top:', round(DK_Z0 - MOD_Z0 - 4.2, 1), 'mm')
    print('DevKit top parts to lid underside:', H - (DK_Z0 + DK_T + DK_TOP), 'mm')
    cols = {'case': [150, 150, 150, 255], 'lid': [210, 210, 210, 110], 'devkit': [30, 90, 200, 255], 'battery': [220, 170, 40, 255],
            'module': [40, 40, 40, 255], 'oled': [20, 160, 200, 255], 'switch': [200, 60, 60, 255], 'button': [60, 180, 60, 255]}
    sc = trimesh.Scene()
    for n, m in {'case': b, 'lid': l, **d}.items():
        t = tm(m); t.visual.face_colors = cols[n]; sc.add_geometry(t, node_name=n, geom_name=n)
    v6 = trimesh.load(f'{SRC}/v6/assembly_v6.glb')
    for g, n in {'geometry_2': 'stopper', 'geometry_4': 'encoder_plate', 'geometry_5': 'encoder',
                 'geometry_6': 'screws', 'geometry_7': 'spool', 'geometry_8': 'spring'}.items():
        sc.add_geometry(v6.geometry[g].copy(), node_name=n, geom_name=n)
    sc.export(f'{OUT}/assembly_v7.glb')
    print('saved')
