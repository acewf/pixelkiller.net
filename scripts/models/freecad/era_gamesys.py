"""
Gamesys: the jackpot. The reel window's bezel round the plan, with its two reel dividers and the pay-line pointers;
the 20 bulbs on the ring at +-2.5 (a socket and a glass each); and a generic pull lever by the right of the ring, which
turns about its axle (x). Our own shapes: no fruit-machine brand marks.
"""
import math

from lib import Model, box, chamfer, lathe, orient, prism, rbox, seg, uv_ball

GOLD = "#ffd23f"
GOLD_DARK = "#c99a1c"
PINK = "#ff6fa0"
PURPLE = "#8c33bf"
PURPLE_DARK = "#4a1766"
CREAM = "#ffe699"
CHROME = "#d9d2e6"


def build():
    m = Model("gamesys")

    # The bezel: a stepped frame round the reels, two dividers between them, the pay-line pointers.
    fr = m.part("bezel")
    outer = rbox(-1.78, 1.78, 0.0, 0.1, -1.78, 1.78, 0.22, "vertical")
    outer = outer.cut(rbox(-1.56, 1.56, -0.1, 0.3, -1.56, 1.56, 0.08, "vertical"))
    fr.add(chamfer(outer, 0.025, lambda e: all(v.Point.y > 0.099 for v in e.Vertexes)), PURPLE_DARK, ang=0.6)
    lip = rbox(-1.6, 1.6, 0.1, 0.13, -1.6, 1.6, 0.1, "vertical")
    lip = lip.cut(rbox(-1.53, 1.53, 0.0, 0.3, -1.53, 1.53, 0.06, "vertical"))
    fr.add(lip, GOLD, ang=0.6)
    for x in (-0.5, 0.5):
        fr.add(chamfer(box(x - 0.035, x + 0.035, 0.0, 0.085, -1.55, 1.55), 0.012), GOLD_DARK)
    for s in (-1, 1):
        # A wedge pointing into the pay line (z = 0), standing on the bezel.
        wedge = prism([(s * 1.92, -0.13), (s * 1.92, 0.13), (s * 1.6, 0.0)], 0.1, 0.16)
        fr.add(chamfer(wedge, 0.012), PINK, ang=0.6)

    # The bulbs: a socket and a glass dome at each of the ring's 20 crossings.
    bl = m.part("bulbs")
    nodes = []
    for a in range(6):
        for b in range(6):
            x, z = a - 2.5, b - 2.5
            if max(abs(x), abs(z)) == 2.5:
                nodes.append((x, z))
    n = seg(8, 0.5, 4)
    for x, z in nodes:
        bl.add(lathe([(0.0, 0.0), (0.085, 0.0), (0.085, 0.035), (0.06, 0.05), (0.0, 0.05)], n, x=x, z=z), PURPLE)
        bl.add(uv_ball(0.075, 0.085, 0.075, (x, 0.118, z), n, seg(5, 0.6, 3)), CREAM)

    # The lever: a housing on the floor right of the ring, an arm that swings about the axle, a ball on top.
    ax = (3.15, 0.3, 0.0)
    lv = m.part("lever", pivot=ax, axis=(1, 0, 0))
    house = rbox(2.95, 3.35, 0.0, 0.42, -0.32, 0.32, 0.08, "vertical")
    lv.add(chamfer(house, 0.03, lambda e: all(v.Point.y > 0.41 for v in e.Vertexes)), PURPLE_DARK, ang=0.6)
    lv.add(orient(lathe([(0.0, 0.0), (0.13, 0.0), (0.13, 1.0), (0.0, 1.0)], seg(16, 0.5, 8)), (3.35, ax[1], 0), (3.42, ax[1], 0)), GOLD_DARK)
    tilt = math.radians(-14)
    top = (3.385, ax[1] + 1.05 * math.cos(tilt), 1.05 * math.sin(tilt))
    lv.add(orient(lathe([(0.0, 0.0), (0.034, 0.0), (0.026, 1.0), (0.0, 1.0)], seg(10, 0.6, 6)), (3.385, ax[1], 0), top), CHROME, smooth=50)
    lv.add(uv_ball(0.12, 0.12, 0.12, top, seg(14, 0.6, 8), seg(9, 0.6, 5)), PINK)
    return m
