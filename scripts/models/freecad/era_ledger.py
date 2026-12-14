"""
Ledger: the cold vault. A generic hardware wallet of our own design: a rounded slab (3.9 x 6.1, centred at z = 0.95,
0.34 tall) in a two-tone shell, a glass screen round the plan (the era draws its nine keys on it), one round confirm
button ringed in light, two side keys and a cable port. No swivel cover, no stick shape, no real device's proportions.
"""
from lib import Model, box, lathe, rbox, seg

VIOLET_DEEP = "#1d1930"
VIOLET_SHELL = "#2c2547"
GLASS = "#0d0b17"
BEZEL = "#3a3160"
VIOLET = "#b79cff"
MINT = "#5cf2b8"
METAL = "#8d88a6"

X0, X1, Z0, Z1, H = -1.95, 1.95, -2.1, 4.0, 0.34


def build():
    m = Model("ledger")

    # The shell: a lower tray and an upper lid, the lid's top edge rounded, a seam between them.
    case = m.part("case")
    tray = rbox(X0, X1, 0.0, 0.15, Z0, Z1, 0.7, "vertical")
    case.add(tray, VIOLET_SHELL, ang=0.35)
    lid = rbox(X0 + 0.015, X1 - 0.015, 0.16, H, Z0 + 0.015, Z1 - 0.015, 0.685, "vtop", rt=0.07)
    case.add(lid, VIOLET_DEEP, ang=0.35)
    case.add(rbox(X0 + 0.03, X1 - 0.03, 0.145, 0.165, Z0 + 0.03, Z1 - 0.03, 0.67, "vertical"), "#120f1f", ang=0.35)

    # The screen: a dark glass panel round the plan, in a raised bezel.
    scr = m.part("screen")
    bezel = rbox(-1.72, 1.72, H - 0.01, H + 0.012, -1.72, 1.72, 0.16, "vertical")
    bezel = bezel.cut(rbox(-1.6, 1.6, H - 0.02, H + 0.03, -1.6, 1.6, 0.1, "vertical"))
    scr.add(bezel, BEZEL, ang=0.5)
    scr.add(rbox(-1.6, 1.6, H - 0.01, H + 0.004, -1.6, 1.6, 0.1, "vertical"), GLASS, ang=0.5)

    # The confirm button: a domed cap in a ring of light, in a shallow well.
    btn = m.part("button", pivot=(0, H, 2.75), axis=(0, 1, 0))
    n = seg(32, 0.5, 14)
    btn.add(lathe([(0.0, H - 0.005), (0.5, H - 0.005), (0.5, H + 0.006), (0.46, H + 0.006), (0.46, H - 0.004), (0.0, H - 0.004)], n, z=2.75), "#141120")
    btn.add(lathe([(0.4, H + 0.004), (0.46, H + 0.004), (0.46, H + 0.016), (0.4, H + 0.016), (0.4, H + 0.004)], n, z=2.75), MINT)
    btn.add(lathe([(0.0, H), (0.38, H), (0.38, H + 0.04), (0.33, H + 0.07), (0.18, H + 0.085), (0.0, H + 0.088)], n, z=2.75), VIOLET, smooth=50)

    # Two side keys on the right edge, and a small status light by the port.
    side = m.part("side keys")
    for z in (0.3, 1.1):
        side.add(rbox(X1 - 0.02, X1 + 0.035, 0.12, 0.24, z - 0.24, z + 0.24, 0.025, "vertical"), METAL, ang=0.6)

    # The cable port at the back end: a rounded slot in a metal surround.
    port = m.part("port")
    surround = rbox(-0.42, 0.42, 0.06, 0.26, Z0 - 0.025, Z0 + 0.02, 0.09, "z")
    port.add(surround, METAL, ang=0.6)
    port.add(rbox(-0.3, 0.3, 0.11, 0.21, Z0 - 0.03, Z0 + 0.0, 0.045, "z"), "#07060c", ang=0.6)
    port.add(box(-0.18, 0.18, 0.145, 0.175, Z0 - 0.028, Z0 - 0.005), "#5a5470")
    port.add(lathe([(0.0, H), (0.05, H), (0.05, H + 0.012), (0.0, H + 0.016)], seg(10, 0.6, 6), x=1.45, z=Z0 + 0.3), MINT)
    return m
