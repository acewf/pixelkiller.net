"""
Gamesys: the jackpot. A modern cabinet in red lacquer and chrome, our own: a moulded frame round the reel window (a
chrome bead at the glass, a dark groove, a rounded lacquer rail with a lit crest, a chrome outer edge, a plinth), two
chrome reel dividers, pay-line pointers and corner studs; a button deck in front with a big spin button. The lever's
housing, its own part. The 20 bulbs on the ring at +-2.5 (a chrome socket and a warm glass dome each); and a generic pull lever (a
chrome hub and shaft, a lacquer ball), which turns about its axle (x). No brand marks, no game's art.
"""
import math

from lib import Model, Raw, chamfer, lathe, orient, prism, rbox, seg, uv_ball

RED = "#e43229"
RED_LIT = "#f5776c"
RED_DEEP = "#8e1916"
RECESS = "#2b0708"
GROOVE = "#170405"
PLINTH = "#3a0809"
CHROME = "#eef0f3"
STEEL = "#7b838e"
STEEL_DARK = "#454b55"
IVORY = "#f6ece4"
GLASS = "#fff6ea"

# The window's inner edge (half-size) and its corner radius: the reels fill it.
A = 1.54
RC = 0.05

# The frame's moulding, inner edge outward: (d, y) points, each run in one colour (a hard edge between runs).
MOULD = [
    (RECESS, [(0.0, 0.0), (0.0, 0.1)]),
    (CHROME, [(0.0, 0.1), (0.012, 0.125), (0.03, 0.138), (0.05, 0.142), (0.07, 0.136), (0.082, 0.122)]),
    (STEEL, [(0.082, 0.122), (0.088, 0.108)]),
    (GROOVE, [(0.088, 0.108), (0.105, 0.104)]),
    (RED, [(0.105, 0.104), (0.12, 0.125), (0.15, 0.145), (0.18, 0.156)]),
    (RED_LIT, [(0.18, 0.156), (0.205, 0.161), (0.23, 0.161)]),
    (RED, [(0.23, 0.161), (0.27, 0.156), (0.3, 0.145), (0.322, 0.132), (0.335, 0.122)]),
    (CHROME, [(0.335, 0.122), (0.344, 0.106), (0.35, 0.085)]),
    (RED_DEEP, [(0.35, 0.085), (0.35, 0.03)]),
    (PLINTH, [(0.35, 0.03), (0.382, 0.03), (0.39, 0.0)]),
]


def path(a, rc, n):
    """A rounded square of half-size a round the origin, anticlockwise from +y: points and outward normals (x, z)."""
    out = []
    for k, (sx, sz) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)]):
        a0 = [0.0, 0.5, 1.0, 1.5][k] * math.pi
        cx, cz = sx * (a - rc), sz * (a - rc)
        for i in range(n + 1):
            t = a0 + 0.5 * math.pi * i / n
            out.append(((cx + rc * math.cos(t), cz + rc * math.sin(t)), (math.cos(t), math.sin(t))))
    return out


def sweep(profile, ring):
    """The profile run round the ring: a closed band, each quad wound to face the profile's outside."""
    pts, tris = [], []
    m = len(ring)
    for (x, z), (nx, nz) in ring:
        for d, y in profile:
            pts.append((x + nx * d, y, z + nz * d))
    k = len(profile)
    for i in range(m):
        j = (i + 1) % m
        (nx, nz) = ring[i][1]
        for s in range(k - 1):
            (d0, y0), (d1, y1) = profile[s], profile[s + 1]
            # The run's outside: across the profile's tangent, up and out of the moulding.
            want = (nx * -(y1 - y0), d1 - d0, nz * -(y1 - y0))
            a, b, c, e = i * k + s, j * k + s, j * k + s + 1, i * k + s + 1
            for t in ((a, b, c), (a, c, e)):
                p0, p1, p2 = (pts[q] for q in t)
                u = [p1[r] - p0[r] for r in range(3)]
                v = [p2[r] - p0[r] for r in range(3)]
                n = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
                tris.append(t if sum(n[r] * want[r] for r in range(3)) >= 0 else (t[0], t[2], t[1]))
    return Raw(pts, tris)


def bar(x, z0, z1, w, h, n):
    """A reel divider: a rod with a round top, lying along z, its ends closed."""
    prof = [(-w, 0.0)] + [(-w * math.cos(math.pi * i / n), h - w + w * math.sin(math.pi * i / n)) for i in range(n + 1)] + [(w, 0.0)]
    pts, tris = [], []
    for z in (z0, z1):
        for px, y in prof:
            pts.append((x + px, y, z))
    k = len(prof)
    for s in range(k - 1):
        a, b, c, e = s, s + 1, k + s + 1, k + s
        tris += [(a, c, b), (a, e, c)]
    for s in range(1, k - 1):
        tris.append((0, s + 1, s))
        tris.append((k, k + s, k + s + 1))
    return Raw(pts, tris)


def dome(r, h, n, nv, c):
    """A low dome standing on the floor at c (x, y, z): a stud, a button cap."""
    prof = [(r, 0.0)] + [(r * math.cos(0.5 * math.pi * i / nv), h * math.sin(0.5 * math.pi * i / nv)) for i in range(1, nv)] + [(0.0, h)]
    return lathe([(rr, c[1] + y) for rr, y in prof], n, x=c[0], z=c[2])


def build():
    m = Model("gamesys")
    # The cabinet: the moulded frame round the reels, its dividers, pointers and studs, and the deck.
    cab = m.part("bezel")
    ring = path(A, RC, seg(6, 0.5, 2))
    for colour, run in MOULD:
        cab.add(sweep(run, ring), colour, smooth=60)
    for x in (-0.5, 0.5):
        cab.add(bar(x, -A, A, 0.034, 0.1, seg(6, 0.5, 3)), CHROME, smooth=70)
    for s in (-1, 1):
        # A pointer standing on the rail at the pay line (z = 0), pointing in.
        tip = prism([(s * 1.98, -0.11), (s * 1.98, 0.11), (s * 1.74, 0.0)], 0.14, 0.19)
        cab.add(chamfer(tip, 0.018, lambda e: any(v.Point.y > 0.189 for v in e.Vertexes)), IVORY, ang=0.6)
    for sx in (-1, 1):
        for sz in (-1, 1):
            c = (sx * (A - RC + 0.2 * 0.7071), 0.155, sz * (A - RC + 0.2 * 0.7071))
            cab.add(dome(0.05, 0.04, seg(12, 0.5, 6), seg(3, 0.5, 2), c), CHROME, smooth=80)

    # The deck in front: a lacquer shelf with a chrome nosing, a big spin button and two small ones.
    deck = rbox(-1.3, 1.3, 0.0, 0.07, 1.99, 2.31, 0.1, "vtop", 0.035)
    cab.add(deck, RED_DEEP, ang=0.9, lin=0.012)
    cab.add(rbox(-1.32, 1.32, 0.0, 0.035, 2.29, 2.35, 0.02, "vertical"), CHROME, ang=0.5)
    for x, r, cap in ((-0.72, 0.09, IVORY), (0.0, 0.13, RED), (0.72, 0.09, IVORY)):
        cab.add(lathe([(r + 0.025, 0.07), (r + 0.025, 0.09), (r + 0.012, 0.1), (r, 0.1), (r, 0.07)], seg(16, 0.5, 8), x=x, z=2.15), CHROME, smooth=60)
        cab.add(dome(r, 0.06, seg(16, 0.5, 8), seg(3, 0.5, 2), (x, 0.095, 2.15)), cap, smooth=80)
        # A highlight on the cap, towards the light.
        cab.add(uv_ball(r * 0.32, 0.01, r * 0.2, (x - r * 0.3, 0.135, 2.15 - r * 0.35), seg(8, 0.5, 4), seg(3, 0.5, 2)), "#ffffff", smooth=80)

    # The bulbs: a chrome socket and a warm glass dome at each of the ring's 20 crossings.
    bl = m.part("bulbs")
    nodes = []
    for a in range(6):
        for b in range(6):
            x, z = a - 2.5, b - 2.5
            if max(abs(x), abs(z)) == 2.5:
                nodes.append((x, z))
    n = seg(10, 0.5, 5)
    for x, z in nodes:
        bl.add(lathe([(0.09, 0.0), (0.09, 0.03), (0.072, 0.045), (0.0, 0.045)], n, x=x, z=z), STEEL, smooth=50)
        bl.add(dome(0.078, 0.06, n, seg(3, 0.5, 2), (x, 0.04, z)), GLASS, smooth=80)

    # The lever's housing: its own part, it stays put while the arm swings.
    hs = m.part("housing")
    hs.add(rbox(2.98, 3.4, 0.0, 0.3, -0.3, 0.3, 0.1, "vtop", 0.06), RED, ang=0.9, lin=0.012)
    hs.add(rbox(3.03, 3.35, 0.0, 0.325, -0.25, 0.25, 0.06, "vtop", 0.02), STEEL_DARK, ang=0.7, lin=0.01)
    hs.add(rbox(3.165, 3.215, 0.3, 0.33, -0.21, 0.21, 0.02, "vertical"), GROOVE, ang=0.9, lin=0.012)

    # The lever: a collar at the slot, a chrome shaft that swings about the axle, a lacquer ball with a lit spot on top.
    ax = (3.15, 0.3, 0.0)
    lv = m.part("lever", pivot=ax, axis=(1, 0, 0))
    lv.add(lathe([(0.0, 0.3), (0.05, 0.3), (0.055, 0.35), (0.045, 0.37), (0.0, 0.37)], seg(14, 0.5, 6), x=3.19), CHROME, smooth=50)
    tilt = math.radians(-14)
    top = (3.19, ax[1] + 1.05 * math.cos(tilt), 1.05 * math.sin(tilt))
    lv.add(orient(lathe([(0.0, 0.0), (0.036, 0.0), (0.026, 1.0), (0.0, 1.0)], seg(12, 0.6, 6)), (3.19, ax[1], 0), top), CHROME, smooth=50)
    lv.add(uv_ball(0.125, 0.125, 0.125, top, seg(18, 0.6, 8), seg(11, 0.6, 5)), RED, smooth=80)
    spot = (top[0] - 0.035, top[1] + 0.085, top[2] + 0.05)
    lv.add(uv_ball(0.04, 0.025, 0.035, spot, seg(8, 0.5, 4), seg(4, 0.5, 2)), "#ffd9d4", smooth=80)
    return m
