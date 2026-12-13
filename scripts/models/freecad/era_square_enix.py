"""
Square Enix: the expedition. Three original, generic fantasy adventurers on the dais's back tier (y = 0.12, z = -1.72,
at x = -1.05, 0.05 and 1.15, facing +z): a climber with a rope coil and a short pick, a shield bearer with a plain round
shield and a short sword, an archer with a hood, a bow and a quiver. Archetypes only: no capes, emblems, star shields,
hammers or armour suits; no braid with twin pistols. Then the dais's four corner pillars (at +-2.1, the one at (2.1,
2.1) broken, its fallen drum beside it), a torch on each, and the relic: an orange crystal in a small gold cradle.
"""
import math

from lib import Model, box, cbox, chamfer, ellipsoid, hi, lathe, orient, ring, rot, seg, uv_ball

SKIN = "#d9a27c"
HAIR = "#4a2f22"
LEATHER = "#7a5236"
BOOT = "#3d2a20"
TROUSER = "#2f3150"
EMBER = "#ff7a3d"
GOLD = "#ffc857"
SAND = "#b8a27a"
TEAL = "#4fd1c5"
TEAL_DARK = "#2a8f87"
STEEL = "#c9ccd6"
STONE = "#a89574"
STONE_DARK = "#7d6d52"

BASE_Y = 0.12
ROW_Z = -1.72


def limb(a, b, r0, r1, n):
    return orient(lathe([(0.0, 0.0), (r0, 0.0), (r1, 1.0), (0.0, 1.0)], n), a, b)


def hero(m, name, x0, kind, tunic, accent):
    """One adventurer, its feet at (x0, BASE_Y, ROW_Z). Local frame: y up, facing +z."""
    p = m.part(name, pivot=(x0, BASE_Y, ROW_Z), axis=(0, 1, 0))
    o = (x0, BASE_Y, ROW_Z)
    P = lambda x, y, z: (o[0] + x, o[1] + y, o[2] + z)  # noqa: E731
    n = seg(8, 0.75, 5)

    # Boots, legs, the tunic over the hips, a belt with a buckle, the neck and head.
    for s in (-1, 1):
        boot = box(o[0] + s * 0.075 - 0.058, o[0] + s * 0.075 + 0.058, o[1], o[1] + 0.12, o[2] - 0.06, o[2] + 0.11)
        p.add(chamfer(boot, 0.025), BOOT)
        p.add(limb(P(s * 0.075, 0.11, 0.01), P(s * 0.078, 0.4, 0.0), 0.05, 0.06, n), TROUSER)
    torso = lathe([(0.0, 0.3), (0.17, 0.3), (0.165, 0.38), (0.15, 0.48), (0.168, 0.66), (0.17, 0.74), (0.12, 0.83), (0.06, 0.86), (0.0, 0.86)], seg(12, 0.5, 6))
    p.add(torso.scaled(1, 1, 0.68).moved(*o), tunic, smooth=50)
    belt = lathe([(0.0, 0.455), (0.157, 0.455), (0.16, 0.5), (0.0, 0.5)], seg(12, 0.5, 6))
    p.add(belt.scaled(1, 1, 0.7).moved(*o), LEATHER)
    if hi():
        p.add(cbox(o[0], o[1] + 0.478, o[2] + 0.112, 0.06, 0.05, 0.02), GOLD)
    p.add(limb(P(0, 0.84, 0), P(0, 0.9, 0), 0.05, 0.05, seg(8, 0.75, 6)), SKIN)
    head = (o[0], o[1] + 0.99, o[2] + 0.005)
    p.add(uv_ball(0.13, 0.135, 0.125, head, seg(12, 0.5, 6), seg(8, 0.5, 4)), SKIN, smooth=60)

    def arm(s, elbow, hand, sleeve=tunic):
        sh = P(s * 0.17, 0.77, 0.0)
        if hi():
            p.add(uv_ball(0.06, 0.06, 0.06, sh, seg(6, 0.67, 4), seg(4, 0.75, 3)), sleeve, smooth=60)
        p.add(limb(sh, P(*elbow), 0.05, 0.045, seg(7, 0.6, 4)), sleeve)
        p.add(limb(P(*elbow), P(*hand), 0.044, 0.038, seg(7, 0.6, 4)), SKIN)
        if hi():
            p.add(uv_ball(0.042, 0.042, 0.042, P(*hand), seg(6, 0.67, 4), seg(4, 0.75, 3)), LEATHER, smooth=60)

    if kind == "climber":
        # Short hair under a teal band; the right arm raised with a short pick, a rope coil across the body, a pack.
        p.add(uv_ball(0.137, 0.1, 0.132, (head[0], head[1] + 0.035, head[2] - 0.012), seg(10, 0.6, 6), seg(5, 0.6, 3)), HAIR, smooth=60)
        p.add(ring(0.131, 0.017, (head[0], head[1] + 0.02, head[2]), seg(14, 0.5, 7), 4), accent)
        arm(1, (0.27, 0.9, 0.06), (0.28, 1.08, 0.1))
        arm(-1, (-0.23, 0.6, 0.03), (-0.24, 0.45, 0.07))
        p.add(limb(P(0.28, 0.98, 0.1), P(0.28, 1.34, 0.12), 0.017, 0.017, 6), LEATHER)
        p.add(limb(P(0.28, 1.33, -0.02), P(0.28, 1.335, 0.13), 0.012, 0.024, 6), STEEL)
        p.add(limb(P(0.28, 1.335, 0.13), P(0.28, 1.3, 0.25), 0.024, 0.006, 6), STEEL)
        c = P(0.0, 0.62, 0.02)
        p.add(ring(0.15, 0.026, c, seg(14, 0.5, 7), 5, axis=(math.sin(math.radians(38)), math.cos(math.radians(38)), 0.0)), SAND, smooth=60)
        pack = box(o[0] - 0.13, o[0] + 0.13, o[1] + 0.48, o[1] + 0.8, o[2] - 0.22, o[2] - 0.09)
        p.add(chamfer(pack, 0.03), LEATHER)
        p.add(box(o[0] - 0.135, o[0] + 0.135, o[1] + 0.62, o[1] + 0.66, o[2] - 0.225, o[2] - 0.1), "#5a3c28")
    elif kind == "bearer":
        # A plain round helmet; a round shield on the left forearm; a short sword low in the right hand.
        helm = lathe([(0.0, 0.97), (0.148, 0.97), (0.148, 0.99), (0.14, 1.04), (0.11, 1.1), (0.06, 1.135), (0.0, 1.14)], seg(12, 0.5, 6))
        p.add(helm.moved(o[0], o[1], o[2] + 0.005), STEEL, smooth=50)
        arm(-1, (-0.25, 0.62, 0.12), (-0.18, 0.6, 0.24))
        arm(1, (0.25, 0.6, 0.04), (0.26, 0.46, 0.1))
        c = P(-0.18, 0.62, 0.29)
        face = lathe([(0.0, 0.0), (0.27, 0.0), (0.27, 0.025), (0.0, 0.06)], seg(18, 0.5, 9))
        p.add(orient(face, c, (c[0], c[1], c[2] + 1.0)), SAND, smooth=35)
        rim = lathe([(0.25, 0.0), (0.28, 0.0), (0.28, 0.035), (0.25, 0.035), (0.25, 0.0)], seg(18, 0.5, 9))
        p.add(orient(rim, c, (c[0], c[1], c[2] + 1.0)), GOLD)
        band = lathe([(0.13, 0.0), (0.17, 0.0), (0.17, 1.0), (0.13, 1.0), (0.13, 0.0)], seg(18, 0.5, 9))
        p.add(orient(band, (c[0], c[1], c[2] + 0.038), (c[0], c[1], c[2] + 0.06)), accent)
        p.add(orient(lathe([(0.0, 0.0), (0.06, 0.0), (0.045, 0.6), (0.0, 1.0)], seg(10, 0.6, 6)), (c[0], c[1], c[2] + 0.05), (c[0], c[1], c[2] + 0.11)), GOLD, smooth=60)
        hand = P(0.26, 0.46, 0.1)
        p.add(cbox(hand[0], hand[1] - 0.05, hand[2] + 0.02, 0.05, 0.025, 0.16), GOLD)
        blade = cbox(hand[0], hand[1] - 0.24, hand[2] + 0.06, 0.012, 0.36, 0.06)
        p.add(rot(blade, (1, 0, 0), -10, (hand[0], hand[1] - 0.05, hand[2] + 0.02)), STEEL)
    else:
        # A hood; the bow held out in the left hand, the right hand at the string; a quiver on the back.
        hood = ellipsoid(0.16, 0.165, 0.155, (head[0], head[1] + 0.01, head[2] - 0.01))
        hood = hood.cut(box(head[0] - 0.3, head[0] + 0.3, head[1] - 0.3, head[1] + 0.3, head[2] + 0.04, head[2] + 0.3))
        hood = hood.cut(box(head[0] - 0.3, head[0] + 0.3, head[1] - 0.3, head[1] - 0.06, head[2] - 0.3, head[2] + 0.3))
        p.add(hood, TEAL_DARK, ang=0.9)
        p.add(rot(cbox(head[0], head[1] + 0.06, head[2] - 0.16, 0.08, 0.08, 0.08), (1, 0, 0), 45, (head[0], head[1] + 0.06, head[2] - 0.16)), TEAL_DARK)
        hand = (-0.42, 0.8, 0.2)
        arm(-1, (-0.31, 0.79, 0.11), hand)
        arm(1, (0.24, 0.8, 0.14), (0.02, 0.82, 0.21))
        H = P(*hand)
        top, bot = P(-0.4, 1.22, 0.24), P(-0.4, 0.38, 0.24)
        bow = [top, P(-0.45, 1.06, 0.24), P(-0.47, 0.8, 0.24), P(-0.45, 0.54, 0.24), bot]
        for a, b in zip(bow, bow[1:]):
            p.add(limb(a, b, 0.016, 0.019, 5), LEATHER)
        p.add(limb(top, bot, 0.005, 0.005, 3), "#efe6d2")
        p.add(limb(P(0.02, 0.82, 0.21), (H[0] - 0.04, H[1], H[2] + 0.03), 0.008, 0.008, 4), SAND)
        q0, q1 = P(0.1, 0.42, -0.15), P(-0.05, 0.95, -0.17)
        p.add(limb(q0, q1, 0.065, 0.07, seg(10, 0.6, 6)), LEATHER)
        for dx in (-0.025, 0.0, 0.025):
            a = (q1[0] + dx, q1[1] - 0.02, q1[2])
            p.add(limb(a, (a[0] - 0.02, a[1] + 0.12, a[2]), 0.007, 0.007, 4), SAND)
            p.add(limb((a[0] - 0.02, a[1] + 0.09, a[2]), (a[0] - 0.026, a[1] + 0.15, a[2]), 0.022, 0.0, 4), accent)


def pillar(m, x, z, drums):
    """A pillar on its plinth: drums, slightly tapering, then a capital (or, broken, a jagged stump)."""
    p = m.part(f"pillar {'n' if z < 0 else 's'}{'w' if x < 0 else 'e'}")
    p.add(chamfer(box(x - 0.24, x + 0.24, 0.0, 0.12, z - 0.24, z + 0.24), 0.03), STONE_DARK)
    n = seg(10, 0.6, 6)
    y = 0.12
    for k in range(drums):
        r0, r1 = 0.16 - 0.008 * k, 0.155 - 0.008 * k
        p.add(lathe([(0.0, y), (r0 - 0.012, y + 0.004), (r0, y + 0.02), (r1, 0.25 + y), (0.0, 0.25 + y)], n, x=x, z=z, phase=0.3 * k), STONE if k % 2 == 0 else SAND)
        y += 0.25
    if drums == 3:
        p.add(lathe([(0.0, y), (0.14, y), (0.2, y + 0.06), (0.0, y + 0.06)], n, x=x, z=z), SAND)
        p.add(chamfer(box(x - 0.21, x + 0.21, y + 0.06, y + 0.13, z - 0.21, z + 0.21), 0.02), STONE)
        top = y + 0.13
    else:
        stump = lathe([(0.0, y), (0.14, y), (0.13, y + 0.06), (0.0, y + 0.1)], 7, x=x, z=z)
        p.add(stump, STONE_DARK)
        top = y + 0.06
        # Its fallen drum, lying beside it.
        p.add(orient(lathe([(0.0, 0.0), (0.15, 0.0), (0.15, 1.0), (0.0, 1.0)], n), (x - 0.05, 0.15, z + 0.42), (x + 0.2, 0.15, z + 0.2)), STONE)
    return top


def torch(m, x, z, y):
    """A brazier on top of a pillar and its flame (the flame is its own part, to flicker)."""
    b = m.part(f"torch {'n' if z < 0 else 's'}{'w' if x < 0 else 'e'}", pivot=(x, y, z), axis=(0, 1, 0))
    n = seg(10, 0.6, 6)
    b.add(lathe([(0.0, y), (0.05, y), (0.04, y + 0.04), (0.11, y + 0.1), (0.12, y + 0.13), (0.0, y + 0.1)], n, x=x, z=z), LEATHER)
    b.add(lathe([(0.0, y + 0.08), (0.1, y + 0.11), (0.09, y + 0.2), (0.05, y + 0.3), (0.0, y + 0.42)], seg(8, 0.75, 5), x=x, z=z), EMBER, smooth=60)
    b.add(lathe([(0.0, y + 0.11), (0.06, y + 0.14), (0.05, y + 0.22), (0.0, y + 0.31)], seg(7, 0.75, 5), x=x + 0.01, z=z + 0.02), GOLD, smooth=60)


def build():
    m = Model("square-enix")
    hero(m, "climber", -1.05, "climber", EMBER, TEAL)
    hero(m, "bearer", 0.05, "bearer", GOLD, TEAL)
    hero(m, "archer", 1.15, "archer", TEAL, EMBER)
    for x in (-2.1, 2.1):
        for z in (-2.1, 2.1):
            top = pillar(m, x, z, 2 if x > 0 and z > 0 else 3)
            torch(m, x, z, top)
    # The relic: a six-sided orange crystal in a gold cradle, resting over the orange plate (-1, 1).
    r = m.part("relic", pivot=(-1.0, 0.14, 1.0), axis=(0, 1, 0))
    r.add(lathe([(0.0, 0.0), (0.09, 0.0), (0.1, 0.03), (0.07, 0.06), (0.0, 0.06)], seg(12, 0.5, 6), x=-1.0, z=1.0), GOLD)
    r.add(lathe([(0.0, 0.05), (0.1, 0.14), (0.1, 0.2), (0.0, 0.32)], 6, x=-1.0, z=1.0, phase=math.pi / 6), "#ff5b37")
    return m
