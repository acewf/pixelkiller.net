"""
Undrd: the machine shop. A generic three-axis mill's tool (spindle head, collet nut, tool holder and a four-flute
helical end mill, as separate parts so the cutter train can spin), a generic machine vise and the stock block it holds.

The tool is modelled at the origin, its cutter tip at y = 0 and its axis on y; the era moves it along the toolpath
(undrd.ts `toolAt`). Proportions follow the traced tool it replaces (undrd.ts `udTool`). The vise and stock sit where
the era's block is: the stock spans x, z in -2.5..2.5 and is 0.36 tall (`BLOCK.h`).
"""
import math

from lib import Model, box, cbox, chamfer, cone, cyl, cyl_ax, fuse, lathe, orient, rot, seg, tube

STEEL = "#b4b7ba"
STEEL_MID = "#94989c"
STEEL_DARK = "#4c5256"
GRAPHITE = "#3b4247"
BLACK = "#16191b"
CYAN = "#33b7ab"
ACC = "#ff5b37"

R = 0.09  # cutter radius
FLUTE = 0.36  # length of cut


def end_mill():
    """Four helical flutes cut into the cutter body, run out into the shank; a chamfered tip."""
    n = seg(40, 0.5, 16)
    twist = 8.0  # radians of turn per unit of length: a ~35 degree helix at this radius
    flutes = 4

    def radial(r, y, a):
        if y > FLUTE + 1e-6:
            return r
        fade = min(1.0, max(0.0, (FLUTE - y) / 0.05))
        u = ((a - twist * y) / (2 * math.pi / flutes)) % 1.0
        gash = math.sin(math.pi * u / 0.74) ** 0.8 if u < 0.74 else 0.0
        return r * (1 - 0.3 * gash * fade)

    rings = seg(11, 0.5, 5)
    prof = [(0.0, 0.0), (R * 0.82, 0.0), (R, 0.016)]
    prof += [(R, 0.016 + (FLUTE - 0.016) * (k + 1) / rings) for k in range(rings)]
    prof += [(R * 0.98, FLUTE + 0.04), (0.078, FLUTE + 0.06), (0.078, 0.6), (0.0, 0.6)]
    return lathe(prof, n, radial=radial)


def collet_nut():
    body = fuse(cone(0.112, 0.135, 0.52, 0.55), cyl(0.135, 0.55, 0.63))
    body = chamfer(body, 0.008, lambda e: abs(e.Vertexes[0].Point.y - 0.63) < 1e-6 and len(e.Vertexes) == 1)
    for k in range(6):
        slot = cbox(0.135, 0.585, 0.0, 0.04, 0.05, 0.03)
        body = body.cut(rot(slot, (0, 1, 0), 60 * k))
    return body


def holder():
    """A steep-taper holder: the taper to the collet, then the flange with its V groove for the tool changer."""
    n = seg(28, 0.5, 12)
    taper = lathe([(0.0, 0.63), (0.11, 0.63), (0.16, 0.8), (0.0, 0.8)], n)
    flange = lathe([(0.0, 0.8), (0.2, 0.8), (0.2, 0.824), (0.183, 0.84), (0.2, 0.856), (0.2, 0.88), (0.0, 0.88)], n)
    return taper, flange


def spindle_body():
    """The cartridge: plain below, six cooling fins above the band, a shoulder into the motor cap."""
    prof = [(0.0, 1.09), (0.22, 1.09)]
    fins = seg(5, 0.6, 3)
    for k in range(fins):
        y = 1.52 + k * (0.5 / (fins - 1))
        prof += [(0.22, y - 0.02), (0.245, y - 0.014), (0.245, y + 0.014), (0.22, y + 0.02)]
    prof += [(0.22, 2.72), (0.2, 2.72), (0.2, 2.84), (0.12, 2.95), (0.0, 2.95)]
    return lathe(prof, seg(24, 0.5, 12))


def build():
    m = Model("undrd")
    axis = (0, 1, 0)

    m.part("endmill", axis=axis).add(end_mill(), STEEL, smooth=55)
    m.part("collet", axis=axis).add(collet_nut(), STEEL_MID)
    taper, flange = holder()
    m.part("holder", axis=axis).add(taper, STEEL_MID).add(flange, STEEL_DARK)

    # The spindle: its nose, a long cartridge with cooling fins, a band of the accent, and the motor cap.
    sp = m.part("spindle")
    sp.add(lathe([(0.0, 0.88), (0.21, 0.88), (0.21, 1.05), (0.225, 1.09), (0.0, 1.09)], seg(26, 0.5, 12)), "#6e7478")
    sp.add(spindle_body(), GRAPHITE)
    sp.add(lathe([(0.224, 1.3), (0.224, 1.34)], seg(24, 0.5, 12)), ACC)

    # The head: a carriage plate on the Z rails behind the spindle, a clamp round the spindle, a cable bend.
    hd = m.part("head")
    plate = chamfer(box(-0.18, 0.42, 1.25, 3.9, -0.42, -0.3), 0.02)
    hd.add(plate, "#2c3337")
    for x in (-0.12, 0.36):
        hd.add(box(x - 0.035, x + 0.035, 1.2, 3.95, -0.46, -0.42), STEEL_MID)
    clamp = fuse(cyl(0.29, 2.18, 2.62), box(-0.2, 0.2, 2.18, 2.62, -0.3, 0.0))
    clamp = clamp.cut(cyl(0.222, 2.1, 2.7))
    clamp = clamp.cut(box(-0.015, 0.015, 2.1, 2.7, 0.15, 0.35))
    hd.add(clamp, "#596166", ang=0.6)
    hd.add(cyl_ax(0.025, (-0.05, 2.4, 0.3), (0.05, 2.4, 0.3)), STEEL, ang=1.0)
    hd.add(box(-0.1, 0.1, 1.1, 1.25, -0.42, -0.22), "#1f2427")
    hd.add(tube([(0.0, 2.95, 0.0), (0.0, 3.15, -0.05), (0.05, 3.3, -0.25)], 0.045), BLACK, ang=0.8)

    # Coolant: a jointed hose (beads) from a block on the nose, aimed at the cutter.
    cl = m.part("coolant")
    cl.add(chamfer(box(0.17, 0.3, 0.92, 1.02, 0.06, 0.2), 0.012), STEEL_DARK)
    pts = [(0.24, 0.94, 0.14), (0.27, 0.8, 0.15), (0.24, 0.62, 0.13), (0.17, 0.46, 0.09), (0.1, 0.36, 0.055)]
    beads = seg(11, 0.55, 6)
    import Part
    import FreeCAD as App
    bs = Part.BSplineCurve()
    bs.interpolate([App.Vector(*p) for p in pts])
    ln = bs.length()
    for k in range(beads):
        a = bs.value(bs.parameterAtDistance(ln * k / beads))
        b = bs.value(bs.parameterAtDistance(ln * (k + 1) / beads))
        mid = (a + b) * 0.5
        bead = lathe([(0.0, 0.0), (0.015, 0.0), (0.024, 0.5), (0.014, 1.0), (0.0, 1.0)], seg(8, 0.75, 6))
        cl.add(orient(bead, (a.x, a.y, a.z), (b.x, b.y, b.z)), CYAN, smooth=50)
    tip = bs.value(bs.LastParameter)
    cl.add(orient(lathe([(0.0, 0.0), (0.02, 0.0), (0.008, 1.0), (0.0, 1.0)], seg(9, 0.67, 6)), (tip.x, tip.y, tip.z), (0.06, 0.3, 0.035)), STEEL)

    # The vise: a fixed jaw with its body at -x, a moving jaw at +x, the screw and its crank; hardened jaw plates.
    vs = m.part("vise")
    H = 0.5
    fixed = chamfer(box(-3.05, -2.62, 0.0, H, -1.55, 1.55), 0.035, lambda e: e.Vertexes[0].Point.y > 1e-6 or e.Vertexes[1].Point.y > 1e-6)
    vs.add(fixed, "#2b3236")
    vs.add(box(-2.62, -2.5, 0.06, 0.46, -1.35, 1.35), STEEL_MID)
    moving = chamfer(box(2.62, 2.95, 0.0, H, -1.45, 1.45), 0.035, lambda e: e.Vertexes[0].Point.y > 1e-6 or e.Vertexes[1].Point.y > 1e-6)
    vs.add(moving, "#2b3236")
    vs.add(box(2.5, 2.62, 0.06, 0.46, -1.35, 1.35), STEEL_MID)
    for z in (-0.9, 0.9):
        bolt = lathe([(0.04, 0.0), (0.04, 1.0), (0.0, 1.0)], seg(8, 0.75, 6))
        vs.add(orient(bolt, (-3.05, 0.3, z), (-3.07, 0.3, z)), STEEL_DARK)
        vs.add(orient(bolt, (2.95, 0.3, z * 0.8), (2.97, 0.3, z * 0.8)), STEEL_DARK)
    screw = lathe([(0.0, 0.0), (0.11, 0.0), (0.11, 0.17), (0.05, 0.17), (0.05, 0.39), (0.0, 0.39)], seg(16, 0.5, 8))
    vs.add(orient(screw, (2.95, 0.24, 0), (3.95, 0.24, 0)), STEEL_DARK)
    vs.add(chamfer(box(3.3, 3.4, 0.2, 0.28, -0.32, 0.32), 0.01), STEEL)
    knob = lathe([(0.0, 0.0), (0.05, 0.0), (0.05, 1.0), (0.0, 1.0)], seg(10, 0.6, 6))
    vs.add(orient(knob, (3.35, 0.24, 0.3), (3.35, 0.24, 0.45)), BLACK)
    vs.add(orient(knob, (3.35, 0.24, -0.3), (3.35, 0.24, -0.45)), BLACK)

    # The stock: a block of steel, its top edges broken.
    st = box(-2.5, 2.5, 0.0, 0.36, -2.5, 2.5)
    st = chamfer(st, 0.025, lambda e: all(abs(v.Point.y - 0.36) < 1e-6 for v in e.Vertexes))
    m.part("stock").add(st, "#3a4146")
    return m
