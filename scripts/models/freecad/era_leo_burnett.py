"""
Leo Burnett: the product shot. A studio turntable (the era draws its nine segments on top, at y 0..0.08) and the two
products that stand on it, on the table's top at y = 0.08, length along x:

- a generic trainer (heel at -x, toe at +x, about 2.5 long): a two-layer sole, an upper lofted from cross-sections
  with a collar opening and its lining, a toe cap, a heel counter, a lace panel with laces, a tongue and a pull tab.
  No swoosh, stripes or any shoe-brand mark.
- a generic small hatchback (nose at +x): a body cut for its wheel arches, a cabin with a glass band and a body-colour roof (no contrasting roof, which would read as one well-known small car),
  lamps, bumpers, mirrors and four wheels, each its own part so it can roll. No recognisable silhouette or grille.

The table, the trainer and the car's body turn about the table's centre (y axis); each wheel about its hub (z).
"""
import math

import FreeCAD as App
import Part

from lib import Model, box, cbox, chamfer, cyl_ax, ellipsoid, lathe, loft, orient, rbox, rot, scaled, seg, spline_prism_xz

GRAPHITE = "#2a2a2a"
TABLE_DARK = "#0e0e0e"
YELLOW = "#ffe600"
PINK = "#ff3d8b"
WHITE = "#f4f4f2"
UPPER = "#d8dade"
LINING = "#3a3a40"
TYRE = "#161618"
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


def upper_height(x):
    """The upper's top line along the foot: tall at the heel, the instep, low at the toe."""
    pts = [(-1.18, 0.76), (-0.85, 0.8), (-0.5, 0.76), (-0.1, 0.66), (0.3, 0.56), (0.7, 0.46), (1.0, 0.4), (1.18, 0.33)]
    for (x0, h0), (x1, h1) in zip(pts, pts[1:]):
        if x <= x1:
            return h0 + (h1 - h0) * (x - x0) / (x1 - x0)
    return pts[-1][1]


def trainer(m):
    p = m.part("trainer", axis=(0, 1, 0))
    base = T
    out = spline_prism_xz(foot_outline(), base, base + 0.045)
    p.add(out, GRAPHITE, ang=0.9, lin=0.015)
    mid = spline_prism_xz(foot_outline(1.0), base + 0.045, base + 0.19)
    mid = chamfer(mid, 0.03, lambda e: all(v.Point.y > base + 0.189 for v in e.Vertexes))
    p.add(mid, WHITE, ang=0.9, lin=0.015)
    # The upper: lofted through cross-sections (flat at the sole, round over the top), then cut into its panels so
    # no two colours share a surface: the toe cap, the heel counter, the quarters, the lace panel; the collar opening
    # is lined.
    secs = []
    for x, w in [(-1.16, 0.2), (-1.05, 0.33), (-0.7, 0.35), (-0.3, 0.33), (0.1, 0.34), (0.5, 0.36), (0.85, 0.33), (1.08, 0.22), (1.17, 0.08)]:
        h = upper_height(x) + base
        y0 = base + 0.17
        pts = [(x, y0, 0.0), (x, y0, -w), (x, y0 + (h - y0) * 0.55, -w * 1.02), (x, h - 0.02, -w * 0.62), (x, h, 0.0), (x, h - 0.02, w * 0.62), (x, y0 + (h - y0) * 0.55, w * 1.02), (x, y0, w)]
        secs.append(pts)
    upper = loft(secs)
    oc = (-0.78, base + 0.86, 0.0)
    opening = ellipsoid(0.36, 0.26, 0.24, oc)
    lining = upper.common(opening).cut(scaled(opening, 0.94, 0.94, 0.86, oc))
    shell = upper.cut(opening)
    q = dict(ang=1.0, lin=0.02, smooth=50)
    p.add(shell.common(box(0.72, 1.4, 0, 2, -1, 1)), YELLOW, **q)
    p.add(shell.common(box(-1.4, -0.92, 0, 2, -1, 1)), YELLOW, **q)
    mid = shell.common(box(-0.92, 0.72, 0, 2, -1, 1))
    lace = box(-0.55, 0.55, base + 0.42, 2, -0.19, 0.19)
    p.add(mid.cut(lace), UPPER, **q)
    p.add(mid.common(lace), PINK, **q)
    p.add(lining, LINING, ang=0.9, lin=0.012)
    for k in range(5):
        x = -0.4 + k * 0.2
        y = upper_height(x) + base - 0.005
        p.add(orient(lathe([(0.0, 0.0), (0.022, 0.0), (0.022, 1.0), (0.0, 1.0)], 6), (x, y, -0.17), (x - 0.05, y + 0.012, 0.17)), WHITE)
    tongue = rot(cbox(-0.6, base + 0.8, 0.0, 0.34, 0.07, 0.3), (0, 0, 1), 22, (-0.6, base + 0.8, 0.0))
    p.add(chamfer(tongue, 0.025), PINK)
    p.add(chamfer(box(-1.24, -1.15, base + 0.66, base + 0.92, -0.06, 0.06), 0.02), PINK)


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
    # The cabin: a loft from the belt line to the roof, glass all round, pillars over it, the roof in body colour.
    cab = rect_loft([(-1.0, 0.62, -0.5, 0.5, base + 0.55), (-0.82, 0.38, -0.42, 0.42, base + 0.92)])
    p.add(cab, GLASS, ang=1.0, lin=0.02)
    for x0, x1 in ((-0.98, -0.86), (-0.26, -0.2), (0.48, 0.62)):
        pillar = rect_loft([(x0, x1, -0.505, 0.505, base + 0.55), (x0 + (0.18 if x0 < -0.5 else -0.14 if x0 > 0 else 0.0), x1 + (0.18 if x0 < -0.5 else -0.14 if x0 > 0 else 0.0), -0.425, 0.425, base + 0.92)])
        p.add(pillar, PINK, ang=1.0, lin=0.02)
    p.add(rbox(-0.86, 0.42, base + 0.9, base + 0.97, -0.44, 0.44, 0.08, "vertical"), PINK, ang=0.6)
    # Lamps, a plain intake, bumpers, mirrors.
    for s_ in (-1, 1):
        p.add(rbox(1.3, 1.375, base + 0.3, base + 0.4, s_ * 0.4 - 0.1, s_ * 0.4 + 0.1, 0.03, "x"), LAMP, ang=0.6)
        p.add(rbox(-1.37, -1.3, base + 0.38, base + 0.48, s_ * 0.38 - 0.1, s_ * 0.38 + 0.1, 0.03, "x"), "#e0204f", ang=0.6)
        p.add(chamfer(box(0.36, 0.48, base + 0.58, base + 0.66, min(s_ * 0.5, s_ * 0.64), max(s_ * 0.5, s_ * 0.64)), 0.012), PINK)
    p.add(rbox(1.34, 1.38, base + 0.17, base + 0.25, -0.3, 0.3, 0.02, "x"), GRAPHITE, ang=0.8)
    p.add(chamfer(box(1.28, 1.42, base + 0.1, base + 0.17, -0.5, 0.5), 0.02), GRAPHITE)
    p.add(chamfer(box(-1.4, -1.3, base + 0.1, base + 0.18, -0.5, 0.5), 0.02), GRAPHITE)
    # The wheels, each its own part turning about its hub.
    for name, x, z in (("wheel fl", 0.76, 0.5), ("wheel fr", 0.76, -0.5), ("wheel rl", -0.74, 0.5), ("wheel rr", -0.74, -0.5)):
        s = 1 if z > 0 else -1
        hub = (x, base + 0.23, z)
        w = m.part(name, pivot=hub, axis=(0, 0, 1))
        n = seg(14, 0.6, 8)
        tyre = lathe([(0.0, -0.09), (0.19, -0.09), (0.225, -0.07), (0.23, 0.0), (0.225, 0.07), (0.19, 0.09), (0.0, 0.09)], n)
        w.add(orient(tyre.moved(0, 0.5, 0), (x, hub[1], z - 0.5), (x, hub[1], z + 0.5)), TYRE, smooth=50)
        cap = lathe([(0.0, 0.0), (0.15, 0.0), (0.15, 0.012), (0.06, 0.025), (0.0, 0.03)], n)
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
