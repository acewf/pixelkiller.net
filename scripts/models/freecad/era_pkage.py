"""
Pkage: club night, candy day. The owner's notable Pkage piece, after the fact: a pyramid of cubes, one cube an artist,
each turning to show the artist's picture on its back.

- The pyramid stands on the nine pads the era draws (y 0..0.06 on the plan): nine cubes on the plan's squares, four
  on them centred on the plan's inner corners, one on top. Each cube is its own part (pivot at its centre), so the
  era turns it about the vertical. Its front (+z, toward the camera) carries a blank name plate; its back carries a
  portrait of our own: flat poster shapes (a ground, a disc behind, a head, shoulders, halftone dots, a stripe) in
  the era's colours, different on every cube. No names, no photographs, no real artist or club.
"""
import random

from lib import Model, box, cbox, chamfer, cyl_ax, lathe, orient, seg

MAG = "#ff2ea6"
LIME = "#c6ff00"
PINK = "#ff7cc6"
WHITE = "#fff4fb"
VIOLET = "#a1086e"
PLUM = "#5e0a4c"
DARK = "#1c0619"
ORANGE = "#ff5b37"

PAD_TOP = 0.06
CUBE = 0.78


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
    return m
