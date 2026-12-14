"""
Pkage: club night, candy day. The owner's notable Pkage piece, after the fact: a pyramid of cubes, one cube an artist,
each turning to show the artist's picture on its back, and a music player beside it.

- The pyramid stands on the nine pads the era draws (y 0..0.06 on the plan): nine cubes on the plan's squares, four
  on them centred on the plan's inner corners, one on top. Each cube is its own part (pivot at its centre), so the
  era turns it about the vertical. Its front (+z, toward the camera) carries a blank name plate; its back carries a
  portrait of our own: flat poster shapes (a ground, a disc behind, a head, shoulders, halftone dots, a stripe) in
  the era's colours, different on every cube. No names, no photographs, no real artist or club.
- The player stands at the front right, its face turned toward the era's camera: a body with a handle, a speaker
  grille, a display with level bars, a progress strip (its fill its own part, which the era runs), and a round play
  button with two small skip buttons.
"""
import random

from lib import Model, Raw, box, cbox, chamfer, cyl_ax, extrude_xy, lathe, move, orient, rbox, rot, seg

MAG = "#ff2ea6"
LIME = "#c6ff00"
PINK = "#ff7cc6"
WHITE = "#fff4fb"
VIOLET = "#a1086e"
PLUM = "#5e0a4c"
CAB = "#3a1033"
DARK = "#1c0619"
ORANGE = "#ff5b37"

PAD_TOP = 0.06
CUBE = 0.78
FACE = -24.0
PLAYER = (2.0, 1.0)
# The player's progress strip, in its own frame: left end, length, and its band.
STRIP = (0.0, 0.34, 0.215, 0.235)


def cubes():
    """The fourteen cubes: (x, y, z) of each centre, base row by row from the back left, then the four, then the top."""
    h = CUBE / 2
    out = [(x, PAD_TOP + h, z) for z in (-1, 0, 1) for x in (-1, 0, 1)]
    out += [(x, PAD_TOP + CUBE + h, z) for z in (-0.5, 0.5) for x in (-0.5, 0.5)]
    out.append((0.0, PAD_TOP + 2 * CUBE + h, 0.0))
    return out


BODIES = [MAG, VIOLET, LIME, PINK, MAG, WHITE, ORANGE, VIOLET, PINK, LIME, MAG, VIOLET, PINK, WHITE]


def disc_z(x, y, z, r, depth, n):
    """A thin disc on a face at z, standing out toward -z (the cube's back) by `depth`."""
    return orient(lathe([(0.0, 0.0), (r, 0.0), (r, 1.0), (0.0, 1.0)], n), (x, y, z), (x, y, z - depth))


def portrait(rng, cx, cy, cz, body):
    """An artist's picture on the cube's back face (-z): poster shapes, never a likeness."""
    grounds = [c for c in (DARK, PLUM, LIME, MAG, PINK, WHITE, VIOLET) if c != body]
    ground = rng.choice(grounds)
    ink = rng.choice([c for c in (DARK, WHITE, LIME, MAG) if c not in (ground,)])
    halo = rng.choice([c for c in (LIME, MAG, PINK, ORANGE, WHITE) if c not in (ground, ink)])
    z = cz - CUBE / 2
    s = 0.31
    out = [(box(cx - s, cx + s, cy - s, cy + s, z - 0.01, z), ground)]
    n = seg(14, 0.5, 8)
    hx = cx + rng.uniform(-0.07, 0.07)
    out.append((disc_z(hx + rng.uniform(-0.06, 0.06), cy + 0.08, z - 0.01, rng.uniform(0.15, 0.2), 0.004, n), halo))
    out.append((disc_z(hx, cy + 0.06, z - 0.014, 0.1, 0.008, n), ink))
    # Shoulders: the upper half of a disc standing on the picture's foot.
    sh = cyl_ax(0.21, (hx, cy - s, z - 0.014), (hx, cy - s, z - 0.022)).common(box(cx - s, cx + s, cy - s, cy - s + 0.2, z - 0.03, z))
    out.append((sh, ink))
    corner = rng.choice([(-1, 1), (1, 1), (1, -1)])
    for i in range(3):
        for j in range(2 - i):
            d = 0.035 - 0.008 * (i + j)
            px = cx + corner[0] * (s - 0.06 - 0.07 * j)
            py = cy + corner[1] * (s - 0.06 - 0.07 * i)
            out.append((cbox(px, py, z - 0.014, d, d, 0.008), ink if ground != ink else WHITE))
    if rng.random() < 0.6:
        y = cy - s + rng.uniform(0.04, 0.1)
        out.append((box(cx - s, cx + s, y, y + 0.025, z - 0.018, z - 0.01), halo))
    return out


def player():
    """The player round the origin, facing +z, standing on the floor."""
    out = []
    body = rbox(-0.42, 0.42, 0.04, 0.46, -0.13, 0.13, 0.07, "z")
    out.append((chamfer(body, 0.012, lambda e: all(abs(v.Point.z) > 0.129 for v in e.Vertexes)), CAB))
    for x in (-0.3, 0.3):
        out.append((chamfer(box(x - 0.08, x + 0.08, 0.0, 0.04, -0.11, 0.11), 0.01), DARK))
        out.append((box(x - 0.025, x + 0.025, 0.44, 0.54, -0.025, 0.025), DARK))
    out.append((chamfer(box(-0.33, 0.33, 0.53, 0.57, -0.035, 0.035), 0.012), DARK))
    n = seg(16, 0.5, 10)
    out.append((orient(lathe([(0.0, 0.0), (0.155, 0.0), (0.155, 1.0), (0.0, 1.0)], n), (-0.2, 0.25, 0.13), (-0.2, 0.25, 0.14)), DARK))
    for r0, r1 in ((0.155, 0.17), (0.08, 0.095)):
        out.append((orient(lathe([(r1, 0.0), (r1, 1.0), (r0, 1.0), (r0, 0.0)], n), (-0.2, 0.25, 0.13), (-0.2, 0.25, 0.15)), MAG))
    out.append((orient(lathe([(0.0, 0.0), (0.04, 0.0), (0.03, 1.0), (0.0, 1.0)], seg(12, 0.5, 6)), (-0.2, 0.25, 0.14), (-0.2, 0.25, 0.17)), PLUM))
    out.append((box(0.0, 0.34, 0.27, 0.39, 0.13, 0.14), DARK))
    for k, h in enumerate([0.05, 0.08, 0.06, 0.09, 0.04, 0.07, 0.05]):
        x = 0.03 + k * 0.045
        out.append((box(x, x + 0.03, 0.29, 0.29 + h, 0.14, 0.146), LIME if k % 2 else MAG))
    out.append((box(STRIP[0], STRIP[0] + STRIP[1], STRIP[2] - 0.006, STRIP[3] + 0.006, 0.13, 0.14), PLUM))
    out.append((orient(lathe([(0.0, 0.0), (0.065, 0.0), (0.065, 0.7), (0.055, 1.0), (0.0, 1.0)], seg(14, 0.5, 8)), (0.08, 0.12, 0.13), (0.08, 0.12, 0.16)), LIME))
    out.append((extrude_xy([(0.06, 0.09), (0.06, 0.15), (0.11, 0.12)], 0.16, 0.166), DARK))
    for x in (0.21, 0.3):
        out.append((orient(lathe([(0.0, 0.0), (0.035, 0.0), (0.035, 1.0), (0.0, 1.0)], seg(12, 0.5, 6)), (x, 0.12, 0.13), (x, 0.12, 0.15)), PINK))
    return out


def faced(shape, at):
    if isinstance(shape, Raw):
        return shape.rotated_y(FACE).moved(at[0], 0, at[1])
    return move(rot(shape, (0, 1, 0), FACE), at[0], 0, at[1])


def build():
    m = Model("pkage")
    rng = random.Random(2009)
    for i, (x, y, z) in enumerate(cubes()):
        body = BODIES[i]
        p = m.part(f"artist {i + 1:02d}", pivot=(x, y, z), axis=(0, 1, 0))
        p.add(chamfer(cbox(x, y, z, CUBE, CUBE, CUBE), 0.028), body, ang=0.6)
        # The name plate on the front: blank, a dot and a rule where a name would go.
        f = z + CUBE / 2
        plate = DARK if body not in (DARK, PLUM) else WHITE
        p.add(chamfer(box(x - 0.27, x + 0.27, y - 0.31, y - 0.15, f, f + 0.014), 0.006), plate)
        p.add(cbox(x - 0.2, y - 0.23, f + 0.018, 0.045, 0.045, 0.01), LIME if body != LIME else MAG)
        p.add(box(x - 0.13, x + 0.2, y - 0.245, y - 0.215, f + 0.014, f + 0.019), WHITE if plate == DARK else DARK)
        for s, c in portrait(rng, x, y, z, body):
            p.add(s, c, ang=0.7)
    pl = m.part("player")
    for s, c in player():
        pl.add(faced(s, PLAYER), c, ang=0.6)
    pr = m.part("progress", pivot=(PLAYER[0], 0, PLAYER[1]))
    pr.add(faced(box(STRIP[0], STRIP[0] + STRIP[1], STRIP[2], STRIP[3], 0.14, 0.146), PLAYER), LIME)
    return m
