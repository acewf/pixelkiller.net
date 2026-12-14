"""
Mobbit: now serving. A commercial waiting room's furniture, generic: the number board's frame round the plan (the era
draws the dot-matrix tiles), a ticket kiosk (x 1.7..2.3, z -1.3..-0.7, 1.6 tall, facing +z), a row of six beam seats
along z = -2.2 (the fourth in coral), and the service desk with its monitor. No queue-system brand marks or signage.
"""
import FreeCAD as App
import Part

from lib import Model, box, chamfer, lathe, orient, rbox, seg

KIOSK = "#4a4234"
KIOSK_DARK = "#2e2920"
TEAL = "#d9962a"
CORAL = "#ff8a7a"
AMBER = "#ffb000"
STEEL = "#9a9588"
DARK = "#15120c"
PAPER = "#f4f1e8"
DESK = "#8c8473"


def seat(x, colour):
    """A moulded shell seat on the beam: a pan with a rolled front edge, a reclined back, a bracket below."""
    out = []
    pan = rbox(x - 0.25, x + 0.25, 0.18, 0.25, -2.38, -1.96, 0.06, "vertical")
    out.append((chamfer(pan, 0.02, lambda e: all(v.Point.y > 0.249 for v in e.Vertexes)), colour))
    back = extrude_zy([(-2.44, 0.22), (-2.36, 0.22), (-2.4, 0.66), (-2.48, 0.66)], x - 0.24, x + 0.24)
    out.append((chamfer(back, 0.015, lambda e: abs(e.Vertexes[0].Point.x - e.Vertexes[-1].Point.x) > 0.1), colour))
    out.append((box(x - 0.05, x + 0.05, 0.16, 0.19, -2.3, -2.1), DARK))
    return out


def extrude_zy(points_zy, x0, x1):
    """A prism over a polygon in the (z, y) plane, extruded along x."""
    w = Part.makePolygon([App.Vector(x0, y, z) for z, y in points_zy] + [App.Vector(x0, points_zy[0][1], points_zy[0][0])])
    return Part.Face(w).extrude(App.Vector(x1 - x0, 0, 0))


def build():
    m = Model("mobbit")

    # The board's frame: a low bezel round the nine tiles, with a screw at each corner.
    bd = m.part("board frame")
    frame = rbox(-1.66, 1.66, 0.0, 0.085, -1.66, 1.66, 0.1, "vertical")
    frame = frame.cut(box(-1.52, 1.52, -0.1, 0.2, -1.52, 1.52))
    bd.add(chamfer(frame, 0.02, lambda e: all(v.Point.y > 0.084 for v in e.Vertexes)), KIOSK_DARK, ang=0.6)
    for x in (-1.59, 1.59):
        for z in (-1.59, 1.59):
            bd.add(lathe([(0.0, 0.085), (0.03, 0.085), (0.03, 0.095), (0.0, 0.1)], seg(8, 0.75, 6), x=x, z=z), STEEL)

    # The kiosk: a plinth, a column, a slanted head with its screen, the ticket slot with a ticket, the button.
    k = m.part("kiosk")
    k.add(chamfer(box(1.66, 2.34, 0.0, 0.08, -1.34, -0.66), 0.02), KIOSK_DARK)
    k.add(rbox(1.74, 2.26, 0.08, 1.2, -1.28, -0.92, 0.05, "vertical"), KIOSK, ang=0.6)
    # The head's front leans back; the screen lies on it, a little proud of the face.
    A, B = (-0.7, 1.02), (-0.95, 1.5)
    head = extrude_zy([(-1.3, 1.0), A, B, (-1.3, 1.6)], 1.72, 2.28)
    k.add(chamfer(head, 0.025, lambda e: abs(e.Vertexes[0].Point.x - e.Vertexes[-1].Point.x) > 0.1), KIOSK, ang=0.6)
    L = ((B[0] - A[0]) ** 2 + (B[1] - A[1]) ** 2) ** 0.5
    d = ((B[0] - A[0]) / L, (B[1] - A[1]) / L)
    nrm = (d[1], -d[0])
    on = lambda t, o: (A[0] + d[0] * L * t + nrm[0] * o, A[1] + d[1] * L * t + nrm[1] * o)  # noqa: E731
    k.add(extrude_zy([on(0.12, -0.01), on(0.88, -0.01), on(0.88, 0.012), on(0.12, 0.012)], 1.79, 2.21), "#4a3410")
    k.add(extrude_zy([on(0.17, 0.0), on(0.83, 0.0), on(0.83, 0.016), on(0.17, 0.016)], 1.83, 2.17), TEAL)
    k.add(extrude_zy([(-1.3, 1.6), B, (B[0], B[1] + 0.06), (-1.3, 1.66)], 1.72, 2.28), AMBER)
    k.add(box(1.86, 2.14, 0.86, 0.92, -0.93, -0.9), DARK)
    k.add(extrude_zy([(-0.92, 0.885), (-0.86, 0.875), (-0.8, 0.84), (-0.8, 0.83), (-0.86, 0.865), (-0.92, 0.875)], 1.92, 2.08), PAPER)
    k.add(orient(lathe([(0.0, 0.0), (0.06, 0.0), (0.06, 0.6), (0.045, 1.0), (0.0, 1.0)], seg(14, 0.5, 8)), (2.0, 0.66, -0.92), (2.0, 0.66, -0.87)), AMBER)
    k.add(orient(lathe([(0.0, 0.0), (0.08, 0.0), (0.08, 1.0), (0.0, 1.0)], seg(14, 0.5, 8)), (2.0, 0.66, -0.93), (2.0, 0.66, -0.915)), KIOSK_DARK)

    # The seats: a beam on two T-legs, six shell seats (the fourth coral).
    st = m.part("seats")
    st.add(chamfer(box(-1.82, 1.82, 0.1, 0.17, -2.27, -2.13), 0.015), DESK)
    for x in (-1.65, 1.65):
        st.add(box(x - 0.035, x + 0.035, 0.0, 0.1, -2.24, -2.16), DESK)
        st.add(chamfer(box(x - 0.06, x + 0.06, 0.0, 0.025, -2.5, -1.9), 0.01), DESK)
    for i in range(6):
        for shape, colour in seat(-1.5 + 0.6 * i, CORAL if i == 3 else TEAL):
            st.add(shape, colour, ang=0.7)

    # The desk: a counter with a modesty panel and a raised transaction ledge, a monitor on a stand, a lamp.
    dk = m.part("desk")
    dk.add(chamfer(box(1.9, 2.9, 0.0, 0.8, -2.9, -2.38), 0.02), KIOSK)
    dk.add(chamfer(box(1.86, 2.94, 0.8, 0.85, -2.94, -2.3), 0.012), DESK)
    dk.add(chamfer(box(1.9, 2.9, 0.85, 1.0, -2.38, -2.3), 0.01), KIOSK_DARK)
    dk.add(chamfer(box(1.86, 2.94, 1.0, 1.03, -2.4, -2.24), 0.01), DESK)
    dk.add(box(1.92, 2.88, 0.32, 0.36, -2.381, -2.375), AMBER)
    dk.add(box(2.37, 2.43, 0.85, 0.93, -2.66, -2.6), DARK)
    dk.add(chamfer(box(2.22, 2.58, 0.92, 1.12, -2.68, -2.63), 0.01), DARK)
    dk.add(box(2.24, 2.56, 0.94, 1.1, -2.631, -2.627), "#4a3a14")
    dk.add(lathe([(0.0, 1.03), (0.04, 1.03), (0.05, 1.07), (0.04, 1.1), (0.0, 1.11)], seg(10, 0.6, 6), x=2.8, z=-2.32), CORAL)
    return m
