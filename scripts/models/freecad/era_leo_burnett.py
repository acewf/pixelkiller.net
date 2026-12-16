"""
Leo Burnett: the product shot. A studio turntable (the era draws its nine segments on top, at y 0..0.08) and the two
products that stand on it, on the table's top at y = 0.08, length along x:

- a generic trainer (heel at -x, toe at +x, about 2.5 long): an outsole with a lip and lugs round its edge, a wedge
  midsole, an upper lofted from the last's sections with its collar line cut down round the ankle and hollowed, and
  on it, each standing proud of the panel under it: a mudguard and toe cap (graphite: the toe is never the ground's
  yellow), a white toe bumper, a quarter panel, a heel counter, a padded collar, an eyestay with five pairs of
  eyelets and crossed round laces, the tongue's rounded top and a pull loop on the heel. No swoosh, stripes or any
  shoe-brand mark.
- a generic small hatchback (nose at +x): a body cut for its wheel arches, with graphite sills and arch flares and a
  white racing stripe, a cabin with a glass band and a body-colour roof (no contrasting roof, which would read as one
  well-known small car), lamps, bumpers, a tail with its lamps, bumper, plate and handle, mirrors and four wheels,
  each its own part so it can roll. No recognisable silhouette or grille.

The table, the trainer and the car's body turn about the table's centre (y axis); each wheel about its hub (z).
"""
import math

import FreeCAD as App
import Part

from lib import Model, box, cbox, chamfer, cyl_ax, ellipsoid, extrude_xy, hi, lathe, loft, move, orient, rbox, rot, scaled, seg, spline_prism_xz

GRAPHITE = "#2a2a2a"
TABLE_DARK = "#0e0e0e"
YELLOW = "#ffe600"
PINK = "#ff3d8b"
WHITE = "#f4f4f2"
UPPER = "#d8dade"
LINING = "#3a3a40"
TYRE = "#0c0c0d"
GLASS = "#283345"
LAMP = "#fff8d1"
HUB = "#b9bcc2"

T = 0.08  # the table's top


def table(m):
    p = m.part("turntable", axis=(0, 1, 0))
    n = seg(44, 0.55, 24)
    p.add(lathe([(0.0, 0.0), (2.06, 0.0), (2.06, T - 0.004), (0.0, T - 0.004)], n), TABLE_DARK)
    p.add(lathe([(2.06, 0.0), (2.3, 0.0), (2.3, 0.1), (2.27, 0.125), (2.08, 0.125), (2.06, 0.1), (2.06, 0.0)], n), GRAPHITE)
    for k in range(16):
        tick = cbox(2.18, 0.127, 0.0, 0.14, 0.006, 0.03)
        p.add(rot(tick, (0, 1, 0), 22.5 * k), YELLOW if k % 4 else PINK)


def foot_outline(scale=1.0, dy=0.0):
    """The sole's outline in the floor plane: a round heel, a waist on the inner (+z) side, a round toe."""
    pts = [(-1.25, 0.0), (-1.2, -0.3), (-0.95, -0.4), (-0.4, -0.38), (0.2, -0.41), (0.8, -0.42), (1.12, -0.32), (1.25, -0.08),
           (1.22, 0.16), (1.02, 0.36), (0.6, 0.42), (0.1, 0.33), (-0.45, 0.31), (-0.95, 0.38), (-1.2, 0.28)]
    return [(x * scale, z * scale) for x, z in pts]


# The last, heel to toe: x, the outer (-z) and inner (+z) sides just inside the sole's outline, and the top line's
# height over the table. The ends close on small sections, so the heel is round in plan and the toe box rounds down.
LAST = [(-1.21, -0.07, 0.06, 0.74), (-1.18, -0.18, 0.16, 0.77), (-1.1, -0.29, 0.26, 0.79), (-0.9, -0.35, 0.33, 0.8),
        (-0.55, -0.33, 0.29, 0.77), (-0.2, -0.33, 0.29, 0.7), (0.15, -0.35, 0.31, 0.58), (0.5, -0.385, 0.345, 0.46),
        (0.8, -0.385, 0.345, 0.39), (1.0, -0.33, 0.31, 0.36), (1.12, -0.25, 0.22, 0.33), (1.18, -0.15, 0.13, 0.29),
        (1.215, -0.06, 0.05, 0.24)]
Q_ANG, Q_LIN = 0.5, 0.01  # the upper's tessellation at full quality
ZC = -0.02  # the throat's centre line: the last leans a little to the outer side


def upper_height(x):
    """The upper's top line along the foot: tall at the heel, the instep, low at the toe."""
    for (x0, _, _, h0), (x1, _, _, h1) in zip(LAST, LAST[1:]):
        if x <= x1:
            return h0 + (h1 - h0) * (x - x0) / (x1 - x0)
    return LAST[-1][3]


def last(off=0.0):
    """The upper as a solid, lofted through the last's sections (flat in the sole, round over the top), grown by `off`: the overlays are cut from a grown one, so they stand proud of the panel under them."""
    wires = []
    y0 = T + 0.17
    for i, (x, zo, zi, h) in enumerate(LAST):
        end = -1 if i < 2 else 1 if i > len(LAST) - 3 else 0
        x, h = x + end * off, h + T + off
        zc, hw = (zo + zi) / 2, max((zi - zo) / 2 + off - 0.03, 0.02)
        pts = [(y0, 0.0), (y0, -1.0), (y0 + (h - y0) * 0.55, -1.03), (h - 0.02, -0.62), (h, 0.0), (h - 0.02, 0.62), (y0 + (h - y0) * 0.55, 1.03), (y0, 1.0)]
        # Every section on the same parameters, so the loft's surface keeps eight spans round (lib's loft, on chord
        # lengths, merges every section's knots, and the mesher then cuts ten times the triangles).
        bs = Part.BSplineCurve()
        bs.interpolate([App.Vector(x, y, zc + hw * k) for y, k in pts], PeriodicFlag=True, Parameters=[float(k) for k in range(len(pts) + 1)])
        wires.append(Part.Wire(bs.toShape()))
    return Part.makeLoft(wires, True, False)


def side(points, z0=-1.0, z1=1.0):
    """A region drawn on the shoe's side (x, height over the table), right across it."""
    return extrude_xy([(x, y + T) for x, y in points], z0, z1)


def trainer(m):
    p = m.part("trainer", axis=(0, 1, 0))
    base = T
    # The outsole: a core, a lip standing out under the midsole, and lugs round its edge.
    p.add(spline_prism_xz(foot_outline(0.96), base, base + 0.03), TYRE, ang=1.2, lin=0.03)
    p.add(spline_prism_xz(foot_outline(1.03), base + 0.028, base + 0.056), GRAPHITE, ang=0.8, lin=0.015)
    edge = Part.BSplineCurve()
    edge.interpolate([App.Vector(x, 0, z) for x, z in foot_outline(1.02)], PeriodicFlag=True)
    n = seg(28, 0.5, 12)
    for pt in edge.discretize(Number=n + 1)[:n]:
        t = edge.tangent(edge.parameter(pt))[0]
        lug = rot(cbox(0, base + 0.028, 0, 0.075, 0.056, 0.08), (0, 1, 0), math.degrees(math.atan2(-t.z, t.x)))
        lug.translate(App.Vector(pt.x, 0, pt.z))
        p.add(lug, GRAPHITE)
    # The midsole: a wedge, thicker under the heel, its top edge broken.
    mid = spline_prism_xz(foot_outline(1.0), base + 0.05, base + 0.34)
    mid = mid.cut(rot(box(-2, 2, base + 0.24, 1, -1, 1), (0, 0, 1), -1.8, (0, base + 0.24, 0)))
    mid = chamfer(mid, 0.03, lambda e: all(v.Point.y > base + 0.195 for v in e.Vertexes))
    p.add(mid, WHITE, ang=0.7, lin=0.012, smooth=30)

    # The upper: the last, its collar line cut down round the ankle, hollowed where the foot goes in. Each overlay is
    # cut from a slightly grown last and the panel under it is cut away, so it stands proud of its neighbours and no
    # two colours share a surface.
    q = dict(ang=Q_ANG, lin=Q_LIN, smooth=55)
    # Round the collar the lower LOD is cut finer than the rest of it, or the lining would show through its rim.
    qc = q if hi() else dict(ang=Q_ANG / 2, lin=Q_LIN / 2, smooth=55)
    body, over, proud, inner = last(), last(0.014), last(0.026), last(-0.05)
    dc = (-0.72, base + 1.04, 0.0)
    dip = ellipsoid(0.44, 0.42, 0.7, dc)
    slot = box(-0.6, 0.5, base + 0.35, 2, ZC - 0.105, ZC + 0.105)
    stay = box(-0.36, 0.64, base + 0.3, 2, ZC - 0.25, ZC + 0.25)
    band = ellipsoid(0.64, 0.5, 0.8, dc).common(box(-2, -0.36, 0, 2, -1, 1))
    counter = side([(-1.4, 0.0), (-0.6, 0.0), (-0.76, 0.5), (-1.0, 0.6), (-1.4, 0.64)])
    quarter = side([(-0.5, 0.0), (-0.14, 0.0), (0.12, 0.9), (-0.16, 0.9)])
    mud = side([(0.05, 0.0), (1.4, 0.0), (1.4, 0.6), (1.0, 0.6), (0.93, 0.31), (0.45, 0.27)])
    bump = box(1.04, 1.4, 0, base + 0.275, -1, 1)
    hollow = inner.common(move(dip, y=-0.08))
    shell = body.cut(dip).cut(hollow)
    panel = shell
    for region in (slot, stay, band, counter, quarter, mud, bump):
        panel = panel.cut(region)
    p.add(panel, UPPER, **q)
    p.add(shell.common(slot), LINING, **q)
    # The lining: the padded collar's inner roll and the hole the foot goes in.
    lining = inner.common(move(dip, y=-0.3)).cut(move(dip, y=-0.025)).cut(ellipsoid(0.27, 0.26, 0.2, (-0.74, base + 0.8, ZC)))
    p.add(lining, LINING, **(dict(ang=0.6, lin=0.015, smooth=55) if hi() else qc))
    # The padded collar, outside: a band under the collar line, round the heel.
    p.add(proud.common(band).cut(dip).cut(hollow), WHITE, **qc)
    # The eyestay round the throat, the heel counter, the quarter panel, the mudguard and the toe bumper.
    p.add(over.common(stay).cut(slot), PINK, **q)
    p.add(over.common(counter).cut(band), PINK, **q)
    p.add(over.common(quarter).cut(stay).cut(band), WHITE, **q)
    p.add(over.common(mud).cut(bump), GRAPHITE, **q)
    p.add(proud.common(bump), WHITE, **q)

    # Five pairs of eyelets on the eyestay, and round laces crossed between them, a bar at each end.
    eye = []
    for k in range(5):
        x = -0.26 + k * 0.19
        y = upper_height(x) + base
        slope = (upper_height(x + 0.05) - upper_height(x - 0.05)) / 0.1
        ln = math.hypot(1.0, slope)
        up = (-slope / ln, 1 / ln, 0.0)
        eye.append((x, y, up))
        for s_ in (-1, 1):
            a = (x, y - 0.006, ZC + s_ * 0.18)
            disc = lathe([(0.042, 0.0), (0.042, 1.0), (0.0, 1.0)], seg(6, 0.5, 4))
            p.add(orient(disc, a, tuple(a[i] + up[i] * 0.022 for i in range(3))), GRAPHITE, smooth=50)

    def hole(k, s_):
        return (eye[k][0] + eye[k][2][0] * 0.03, eye[k][1] + 0.03, ZC + s_ * 0.18)

    def lace(a, b):
        return orient(lathe([(0.0, 0.0), (0.02, 0.0), (0.02, 1.0), (0.0, 1.0)], seg(5, 0.5, 3)), a, b)

    for k in (0, 4):
        p.add(lace(hole(k, -1), hole(k, 1)), WHITE)
    for k in range(4):
        for s_ in (-1, 1):
            p.add(lace(hole(k, s_), hole(k + 1, -s_)), WHITE)
    # The tongue's rounded top, standing out of the collar, and the heel's pull loop, fused into the collar and counter.
    flap = rbox(-0.3, 0.0, 0.0, 0.05, -0.14, 0.14, 0.09, "vertical")
    flap = rot(flap, (0, 0, 1), -34)
    flap.translate(App.Vector(-0.33, base + 0.685, ZC))
    p.add(flap, PINK, ang=0.6, lin=0.01, smooth=35)
    c = (-1.2, base + 0.74)

    def disc_xy(rx, ry, z0, z1):
        pts = [App.Vector(c[0] + rx * math.cos(2 * math.pi * i / 12), c[1] + ry * math.sin(2 * math.pi * i / 12), z0) for i in range(12)]
        return Part.Face(Part.makePolygon(pts + [pts[0]])).extrude(App.Vector(0, 0, z1 - z0))

    p.add(disc_xy(0.11, 0.14, -0.045 + ZC, 0.045 + ZC).cut(disc_xy(0.06, 0.09, -0.1, 0.1)), GRAPHITE, smooth=50)


def car(m):
    p = m.part("car", axis=(0, 1, 0))
    base = T
    # The body: a side profile extruded across, cut for the wheels, rounded in plan.
    side = [(-1.34, 0.12), (1.3, 0.12), (1.36, 0.2), (1.36, 0.36), (1.26, 0.48), (0.62, 0.56), (-1.2, 0.58), (-1.34, 0.5)]
    w = Part.makePolygon([App.Vector(x, y + base, -0.56) for x, y in side] + [App.Vector(side[0][0], side[0][1] + base, -0.56)])
    body = Part.Face(w).extrude(App.Vector(0, 0, 1.12))
    plan = rbox(-1.4, 1.42, base, base + 0.7, -0.56, 0.56, 0.26, "vertical")
    body = body.common(plan)
    body = chamfer(body, 0.04, lambda e: all(v.Point.y > base + 0.45 for v in e.Vertexes))
    for x in (-0.74, 0.76):
        body = body.cut(cyl_ax(0.28, (x, base + 0.23, -0.7), (x, base + 0.23, 0.7)))
    p.add(body, PINK, ang=1.0, lin=0.015)
    # A white racing stripe over the bonnet, the roof and the tail, standing a hair proud of the paint; graphite sills
    # between the wheels and a flare round each arch.
    stripe = scaled(body, 1.006, 1.03, 1.0, (0.0, base + 0.3, 0.0)).common(box(-2, 2, base + 0.3, 2, -0.11, 0.11))
    p.add(stripe, WHITE, ang=1.0, lin=0.015)
    p.add(box(-0.84, 0.4, base + 0.9, base + 0.978, -0.11, 0.11), WHITE)
    p.add(chamfer(box(-0.47, 0.49, base + 0.1, base + 0.21, -0.58, 0.58), 0.02), GRAPHITE)
    for x in (-0.74, 0.76):
        for s_ in (-1, 1):
            arch = cyl_ax(0.305, (x, base + 0.23, s_ * 0.44), (x, base + 0.23, s_ * 0.582)).cut(cyl_ax(0.268, (x, base + 0.23, -0.7), (x, base + 0.23, 0.7)))
            p.add(arch.common(box(-2, 2, base + 0.12, 2, -1, 1)), GRAPHITE, ang=0.8, lin=0.015, smooth=50)
    # The cabin: a loft from the belt line to the roof, glass all round, pillars over it, the roof in body colour.
    cab = rect_loft([(-1.0, 0.62, -0.5, 0.5, base + 0.55), (-0.82, 0.38, -0.42, 0.42, base + 0.92)])
    p.add(cab, GLASS, ang=1.0, lin=0.02)
    for x0, x1 in ((-0.98, -0.86), (-0.26, -0.2), (0.48, 0.62)):
        pillar = rect_loft([(x0, x1, -0.505, 0.505, base + 0.55), (x0 + (0.18 if x0 < -0.5 else -0.14 if x0 > 0 else 0.0), x1 + (0.18 if x0 < -0.5 else -0.14 if x0 > 0 else 0.0), -0.425, 0.425, base + 0.92)])
        p.add(pillar, PINK, ang=1.0, lin=0.02)
    p.add(rbox(-0.86, 0.42, base + 0.9, base + 0.97, -0.44, 0.44, 0.08, "vertical"), PINK, ang=0.6)
    # Lamps, a plain intake, bumpers, mirrors.
    for s_ in (-1, 1):
        p.add(rbox(1.3, 1.375, base + 0.3, base + 0.4, s_ * 0.4 - 0.1, s_ * 0.4 + 0.1, 0.03, "x"), LAMP, ang=0.9)
        p.add(rbox(-1.375, -1.24, base + 0.3, base + 0.48, s_ * 0.4 - 0.11, s_ * 0.4 + 0.11, 0.03, "x"), "#e0204f", ang=0.9)
        p.add(chamfer(box(0.36, 0.48, base + 0.58, base + 0.66, min(s_ * 0.5, s_ * 0.64), max(s_ * 0.5, s_ * 0.64)), 0.012), PINK)
    p.add(rbox(1.34, 1.38, base + 0.17, base + 0.25, -0.3, 0.3, 0.02, "x"), GRAPHITE, ang=0.8)
    p.add(chamfer(box(1.28, 1.42, base + 0.1, base + 0.17, -0.5, 0.5), 0.02), GRAPHITE)
    # The tail: a deep bumper, a plate on it and a handle strip over the stripe, between the lamps.
    p.add(chamfer(box(-1.43, -1.28, base + 0.1, base + 0.24, -0.52, 0.52), 0.02), GRAPHITE)
    p.add(box(-1.44, -1.4, base + 0.13, base + 0.21, -0.17, 0.17), WHITE)
    p.add(box(-1.365, -1.3, base + 0.43, base + 0.46, -0.2, 0.2), GRAPHITE)
    # The wheels, each its own part turning about its hub.
    for name, x, z in (("wheel fl", 0.76, 0.5), ("wheel fr", 0.76, -0.5), ("wheel rl", -0.74, 0.5), ("wheel rr", -0.74, -0.5)):
        s = 1 if z > 0 else -1
        hub = (x, base + 0.23, z)
        w = m.part(name, pivot=hub, axis=(0, 0, 1))
        n = seg(14, 0.6, 8)
        tyre = lathe([(0.0, -0.09), (0.19, -0.09), (0.225, -0.07), (0.23, 0.0), (0.225, 0.07), (0.19, 0.09), (0.0, 0.09)], n)
        w.add(orient(tyre.moved(0, 0.5, 0), (x, hub[1], z - 0.5), (x, hub[1], z + 0.5)), TYRE, smooth=50)
        cap = lathe([(0.0, 0.0), (0.12, 0.0), (0.12, 0.012), (0.05, 0.025), (0.0, 0.03)], n)
        w.add(orient(cap, (x, hub[1], z + s * 0.089), (x, hub[1], z + s * 1.089)), HUB, smooth=40)


def rect_loft(rects):
    """A ruled loft through rounded rectangles in the floor plane: (x0, x1, z0, z1, y)."""
    secs = []
    for x0, x1, z0, z1, y in rects:
        r = min(0.08, (x1 - x0) / 3, (z1 - z0) / 3)
        pts = []
        for cx, cz, a0 in ((x1 - r, z1 - r, 0), (x0 + r, z1 - r, 90), (x0 + r, z0 + r, 180), (x1 - r, z0 + r, 270)):
            for k in range(3):
                a = math.radians(a0 + 45 * k)
                pts.append((cx + r * math.cos(a), y, cz + r * math.sin(a)))
        secs.append(pts)
    return loft(secs, ruled=True)


def build():
    m = Model("leo-burnett")
    table(m)
    trainer(m)
    car(m)
    return m
