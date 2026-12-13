"""
Novabase: module 1 of 12. A mid-2000s e-learning course player round the nine lesson tiles the era draws (y 0..0.04):

- the player's bevelled frame lying round the plan, with its title bar along the back (three window buttons);
- a silver flat-panel monitor on a stand at the back right, its front turned toward the era's camera, showing the
  course: a title bar, a module menu, a quiz (three answers with radio buttons, one picked), a progress track; the
  progress fill, Back and Next are their own parts, so the era can fill the bar and press Next;
- a 3D bar chart on a plate at the back left, with its axes;
- seven coin stacks along the front, rising left to right into a chart (two to nine coins, plain faces).

Our own shapes: no bank's name or mark, and the coins carry no currency or national symbol.
"""
import math

from lib import Model, Raw, box, chamfer, extrude_xy, lathe, move, orient, rbox, rot, seg

BLUE = "#0b4fb8"
BLUE_SOFT = "#5b7fb8"
PAPER = "#f4f7fb"
PALE = "#dfe7f2"
SLATE = "#8a9bb5"
INK = "#10233f"
SILVER = "#c9ced6"
SILVER_DARK = "#9aa3b0"
FRAME = "#b8c2d0"
GOLD = "#c99a2e"
GOLD_LIGHT = "#e0b84f"
GREEN = "#2f8f4e"

FACE = -20.0
MONITOR = (2.0, -1.0)
CHART = (-2.0, -2.0)
COIN_X = [-1.25, -0.75, -0.25, 0.25, 0.75, 1.25, 1.75]
COIN_N = [2, 3, 4, 4, 6, 7, 9]
COIN_Z = 2.0
COIN_R = 0.16
COIN_T = 0.06
# The screen's face (local z), the progress track's left end and length.
FACE_Z = 0.035
TRACK = (-0.16, 0.52, 0.565, 0.595)


def faced(shape, centre):
    """A shape (a solid or a raw mesh) built round the origin facing +z, turned to face the camera and placed."""
    if isinstance(shape, Raw):
        return shape.rotated_y(FACE).moved(centre[0], 0, centre[1])
    return move(rot(shape, (0, 1, 0), FACE), centre[0], 0, centre[1])


def disc_on(x, y, z, r, depth, n):
    """A thin disc on a front at z, facing +z."""
    return orient(lathe([(0.0, 0.0), (r, 0.0), (r, 1.0), (0.0, 1.0)], n), (x, y, z), (x, y, z + depth))


def build():
    m = Model("novabase")

    # The player's frame round the plan, and its title bar along the back with three window buttons.
    fr = m.part("frame")
    ring = rbox(-1.66, 1.66, 0.0, 0.06, -1.66, 1.66, 0.06, "vertical").cut(box(-1.52, 1.52, -0.1, 0.2, -1.52, 1.52))
    fr.add(chamfer(ring, 0.018, lambda e: all(v.Point.y > 0.059 for v in e.Vertexes)), FRAME, ang=0.6)
    fr.add(chamfer(box(-1.66, 1.66, 0.0, 0.075, -1.92, -1.66), 0.015, lambda e: all(v.Point.y > 0.074 for v in e.Vertexes)), BLUE)
    for k, x in enumerate((1.12, 1.29, 1.46)):
        fr.add(chamfer(box(x - 0.06, x + 0.06, 0.075, 0.095, -1.85, -1.73), 0.006), "#eef2f7" if k < 2 else "#e05a3a")
    fr.add(box(-1.5, -0.4, 0.075, 0.085, -1.81, -1.77), "#eef2f7")

    # The monitor, built facing +z round the origin, then turned and placed.
    mon = []
    mon.append((rbox(-0.22, 0.22, 0.0, 0.03, -0.2, 0.06, 0.05, "vertical"), SILVER_DARK))
    mon.append((box(-0.05, 0.05, 0.03, 0.42, -0.1, -0.04), SILVER_DARK))
    mon.append((chamfer(box(-0.3, 0.3, 0.46, 0.96, -0.14, -0.05), 0.02), SILVER_DARK))
    mon.append((chamfer(box(-0.44, 0.44, 0.36, 1.04, -0.05, 0.03), 0.018), SILVER))
    mon.append((box(-0.06, 0.06, 0.375, 0.385, 0.03, 0.034), SLATE))
    mt = m.part("monitor")
    for s, c in mon:
        mt.add(faced(s, MONITOR), c, ang=0.6)

    sc = m.part("screen")
    z0, z1 = 0.03, FACE_Z
    screen = [
        (box(-0.4, 0.4, 0.4, 1.0, z0, z1), PAPER),
        (box(-0.4, 0.4, 0.93, 1.0, z1, z1 + 0.004), BLUE),
        (box(-0.38, -0.2, 0.44, 0.91, z1, z1 + 0.003), PALE),
        (box(-0.16, 0.2, 0.86, 0.885, z1, z1 + 0.004), INK),
        (box(TRACK[0], TRACK[0] + TRACK[1], 0.56, 0.6, z1, z1 + 0.003), PALE),
    ]
    for k in range(5):
        y = 0.86 - k * 0.075
        screen.append((box(-0.36, -0.22, y, y + 0.022, z1 + 0.003, z1 + 0.006), BLUE if k == 3 else SLATE))
    # The quiz: three answers, each a radio button and a line; the second is picked.
    for k in range(3):
        y = 0.79 - k * 0.07
        screen.append((disc_on(-0.13, y, z1, 0.02, 0.004, seg(12, 0.5, 6)), SLATE))
        if k == 1:
            screen.append((disc_on(-0.13, y, z1 + 0.004, 0.011, 0.003, seg(10, 0.5, 6)), BLUE))
        screen.append((box(-0.09, 0.3 - 0.06 * k, y - 0.01, y + 0.01, z1, z1 + 0.003), SLATE))
    screen.append((extrude_xy([(0.3, 0.65), (0.36, 0.71), (0.33, 0.71), (0.3, 0.68), (0.28, 0.7), (0.26, 0.7)], z1, z1 + 0.004), GREEN))
    for s, c in screen:
        sc.add(faced(s, MONITOR), c)

    px, pz = MONITOR
    pr = m.part("progress", pivot=(px, 0, pz))
    pr.add(faced(box(TRACK[0], TRACK[0] + TRACK[1], TRACK[2], TRACK[3], z1 + 0.003, z1 + 0.008), MONITOR), BLUE)

    for name, x0, x1, colour, ink, arrow in (
        ("back", -0.16, -0.0, "#d7dce4", INK, [(-0.04, 0.47), (-0.04, 0.5), (-0.12, 0.485)]),
        ("next", 0.2, 0.36, "#2f6fd0", "#f4f7fb", [(0.24, 0.47), (0.24, 0.5), (0.32, 0.485)]),
    ):
        b = m.part(name, pivot=(px, 0, pz))
        b.add(faced(chamfer(box(x0, x1, 0.45, 0.52, z1, z1 + 0.03), 0.008), MONITOR), colour)
        # A bevel: a lighter top and a darker foot, as the era's buttons have.
        b.add(faced(box(x0 + 0.01, x1 - 0.01, 0.51, 0.514, z1 + 0.03, z1 + 0.033), MONITOR), "#f4f7fb")
        b.add(faced(extrude_xy(arrow, z1 + 0.03, z1 + 0.036), MONITOR), ink)

    # The bar chart on its plate, with its two axes.
    ch = m.part("chart")
    chart = [(chamfer(box(-0.4, 0.4, 0.0, 0.04, -0.36, 0.36), 0.012), PALE)]
    chart.append((box(-0.34, -0.32, 0.04, 0.84, -0.26, -0.24), INK))
    chart.append((box(-0.34, 0.36, 0.04, 0.06, -0.26, -0.24), INK))
    for k, h in enumerate([0.22, 0.36, 0.5, 0.7]):
        x = -0.2 + k * 0.15
        chart.append((chamfer(box(x - 0.055, x + 0.055, 0.04, 0.04 + h, -0.2, 0.1), 0.01), BLUE if k == 3 else BLUE_SOFT))
    for s, c in chart:
        ch.add(faced(s, CHART), c, ang=0.6)

    # The coin stacks: plain coins with a bevelled top, a little out of true, two tones by turns.
    co = m.part("coins")
    n = seg(14, 0.6, 8)
    for x, count in zip(COIN_X, COIN_N):
        for i in range(count):
            y0 = i * COIN_T
            dx = 0.012 * math.sin(i * 2.3 + x * 5.0)
            dz = 0.012 * math.cos(i * 1.7 + x * 3.0)
            prof = [(0.0, y0), (COIN_R, y0), (COIN_R, y0 + COIN_T - 0.012), (COIN_R - 0.014, y0 + COIN_T), (0.0, y0 + COIN_T)]
            co.add(lathe(prof, n, x=x + dx, z=COIN_Z + dz), GOLD if i % 2 else GOLD_LIGHT)
    return m
