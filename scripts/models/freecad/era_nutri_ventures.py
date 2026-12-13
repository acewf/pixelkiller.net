"""
Nutri-Ventures: Saturday morning. The five creatures, original and ours, built from the same recipe as the SVG props
(src/components/eras/props/critters.ts, CRITTER_STYLE): small round balls of fur, wider than tall, stub feet and arms,
little ears, a bulldog muzzle with a nose and two underbite teeth, large eyes, one flat colour each with its shade and
light, and an original top-knot (curl, twin leaves, leaf, bud, tuft). No show names, logos or text.

Each stands on y = 0 at the centre of its plot (cell (cx, cz) is at x = cx - 1, z = cz - 1), turned to face the era's
camera (yaw -15 degrees); each is its own part so it can hop.
"""
import math

from lib import Model, hi, lathe, orient, seg, uv_ball

NAVY = "#1b1f3b"
PAPER = "#fffdf6"
CHEEK = "#ff9aa8"
LEAF = "#4fb36a"
LEAF_LIGHT = "#8ed15a"
BUD = "#e8452c"

CRITTERS = [
    ((0, 0), "#f0679b", "#c7417a", "#ffc2d6", "curl", 0.92),
    ((2, 0), "#4fb36a", "#2f8a4c", "#bfeab0", "twin", 0.9),
    ((1, 1), "#ffc23d", "#e09a12", "#fff0b8", "leaf", 1.08),
    ((2, 2), "#2fb7c4", "#1b8d9c", "#b9eef0", "bud", 0.98),
    ((0, 2), "#ff5b37", "#d63a17", "#ffc8a8", "tuft", 1.0),
]
NAMES = {"curl": "critter-curl", "twin": "critter-twin", "leaf": "critter-leaf", "bud": "critter-bud", "tuft": "critter-tuft"}
YAW = -15.0


def critter(colour, shade, light, top, scale):
    """One creature at the origin, facing +z: a list of (raw mesh, colour)."""
    R = 0.31 * scale
    SQ = 0.9
    cy = R * SQ + 0.035
    out = []

    def fur(th, ph):
        amp = 0.075 if ph > 0.55 else 0.05 if ph > -0.5 else 0.02
        return 1 + amp * (0.55 + 0.45 * math.sin(9 * th) * math.sin(5 * ph + 0.8))

    out.append((uv_ball(R, R * SQ, R * 0.94, (0, cy, 0), seg(17, 0.6, 9), seg(10, 0.6, 6), bump=fur), colour))
    # Feet and arms in the shade colour; little ears.
    for s in (-1, 1):
        out.append((uv_ball(0.1 * scale, 0.05 * scale, 0.12 * scale, (s * 0.13 * scale, 0.045 * scale, 0.07 * scale), seg(7, 0.72, 5), seg(4, 0.75, 3)), shade))
        out.append((uv_ball(0.07 * scale, 0.1 * scale, 0.07 * scale, (s * 0.3 * scale, cy - 0.06 * scale, 0.05 * scale), seg(6, 0.67, 4), seg(4, 0.75, 3)), shade))
        if not hi():
            continue
        ear = lathe([(0.0, 0.0), (0.06 * scale, 0.0), (0.035 * scale, 0.07 * scale), (0.0, 0.11 * scale)], seg(7, 0.75, 4))
        base = (s * 0.19 * scale, cy + 0.19 * scale, 0.02 * scale)
        out.append((orient(ear, base, (base[0] + s * 0.07 * scale, base[1] + 0.1 * scale, base[2])), shade))
    # The face: a light muzzle with a navy nose and two teeth, big eyes with pupils and a glint, pink cheeks.
    fz = R * 0.94
    out.append((uv_ball(0.19 * scale, 0.11 * scale, 0.1 * scale, (0, cy - 0.11 * scale, fz - 0.035 * scale), seg(10, 0.6, 6), seg(6, 0.67, 4)), light))
    out.append((uv_ball(0.055 * scale, 0.035 * scale, 0.04 * scale, (0, cy - 0.035 * scale, fz + 0.045 * scale), seg(8, 0.75, 5), seg(5, 0.8, 3)), NAVY))
    for s in (-1, 1):
        e = (s * 0.12 * scale, cy + 0.085 * scale, fz - 0.03 * scale)
        out.append((uv_ball(0.085 * scale, 0.09 * scale, 0.06 * scale, e, seg(8, 0.75, 5), seg(6, 0.67, 4)), PAPER))
        out.append((uv_ball(0.04 * scale, 0.044 * scale, 0.025 * scale, (e[0], e[1] - 0.005 * scale, e[2] + 0.05 * scale), seg(7, 0.72, 5), seg(4, 0.75, 3)), NAVY))
        if not hi():
            continue
        tooth = lathe([(0.0, 0.0), (0.018 * scale, 0.0), (0.016 * scale, 0.035 * scale), (0.0, 0.04 * scale)], 4, phase=math.pi / 4)
        out.append((tooth.moved(s * 0.04 * scale, cy - 0.175 * scale, fz + 0.05 * scale), PAPER))
        out.append((uv_ball(0.012 * scale, 0.012 * scale, 0.008 * scale, (e[0] + 0.014 * scale, e[1] + 0.016 * scale, e[2] + 0.072 * scale), 4, 3), PAPER))
        out.append((uv_ball(0.04 * scale, 0.03 * scale, 0.02 * scale, (s * 0.2 * scale, cy - 0.06 * scale, fz - 0.06 * scale), 6, 3), CHEEK))
    # The top-knot.
    top_y = cy + R * SQ * 1.05
    if top == "curl":
        pts = [(0.0, 0.0), (0.0, 0.07), (0.03, 0.13), (0.08, 0.15), (0.12, 0.12), (0.115, 0.08), (0.08, 0.07), (0.07, 0.1)]
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            seg_ = lathe([(0.0, 0.0), (0.022, 0.0), (0.022, 1.0), (0.0, 1.0)], 5)
            out.append((orient(seg_, (x0 * scale, top_y + y0 * scale - 0.02, 0), (x1 * scale, top_y + y1 * scale - 0.02, 0)), shade))
            out.append((uv_ball(0.022, 0.022, 0.022, (x1 * scale, top_y + y1 * scale - 0.02, 0), 5, 3), shade))
    elif top in ("twin", "leaf"):
        leaves = [(-1, LEAF), (1, LEAF_LIGHT)] if top == "twin" else [(0.35, LEAF)]
        for s, c in leaves:
            ln = 0.2 * scale
            leaf = uv_ball(0.055 * scale, ln / 2, 0.018 * scale, (0, ln / 2, 0), seg(8, 0.75, 5), seg(6, 0.67, 4))
            ang = math.radians(40 * s)
            a = (0, top_y - 0.03, 0)
            b = (math.sin(ang), top_y - 0.03 + math.cos(ang), 0)
            out.append((orient(leaf.scaled(1, 1 / ln, 1), a, (a[0] + (b[0] - a[0]) * ln, a[1] + (b[1] - a[1]) * ln, 0)), c))
    elif top == "bud":
        out.append((orient(lathe([(0.0, 0.0), (0.012, 0.0), (0.012, 1.0), (0.0, 1.0)], 5), (0, top_y - 0.03, 0), (0, top_y + 0.1 * scale, 0)), LEAF))
        out.append((uv_ball(0.05 * scale, 0.05 * scale, 0.05 * scale, (0, top_y + 0.13 * scale, 0), seg(8, 0.75, 5), seg(6, 0.67, 4)), BUD))
    else:
        for dx, h in ((-0.06, 0.12), (0.0, 0.17), (0.06, 0.13)):
            spike = lathe([(0.0, 0.0), (0.04 * scale, 0.0), (0.0, 1.0)], seg(6, 0.67, 4))
            a = (dx * scale, top_y - 0.04, 0)
            out.append((orient(spike, a, (a[0] + dx * 0.8 * scale, a[1] + h * scale, 0.01)), colour))
    return out


def build():
    m = Model("nutri-ventures")
    for (cx, cz), colour, shade, light, top, scale in CRITTERS:
        x, z = cx - 1.0, cz - 1.0
        p = m.part(NAMES[top], pivot=(x, 0.0, z), axis=(0, 1, 0))
        for raw, c in critter(colour, shade, light, top, scale):
            p.add(raw.rotated_y(YAW).moved(x, 0.0, z), c, smooth=65)
    return m

