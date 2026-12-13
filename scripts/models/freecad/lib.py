"""
Shared helpers for the era models (#35). Every model is authored in world units, Y up, exactly where the era places it:
a plan cell is 1.0, the floor is y = 0, the plan spans -1.5..1.5 in x and z.

A model is a list of named parts (glTF nodes, at most 16 an era), each with a pivot (for rigid animation) and a list
of primitives, one flat colour each. A primitive is a FreeCAD solid (meshed by MeshPart) or a raw mesh built here
(lathes, bumpy spheres, the end mill's helical flutes).

Run through freecadcmd by build_all.py, which sets QUALITY ("hi" or "lo") before the era scripts run.
"""
import json
import math

import FreeCAD as App
import MeshPart
import Part

V = App.Vector
QUALITY = "hi"


def hi():
    return QUALITY == "hi"


def seg(n, lo_ratio=0.5, least=3):
    """A segment count for raw meshes: n at full quality, fewer for the lower LOD."""
    return n if hi() else max(min(least, n), int(round(n * min(lo_ratio, 0.5))))


def hexc(h):
    h = h.lstrip("#")
    return [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]


# ------------------------------------------------------------------ solids, Y up

def box(x0, x1, y0, y1, z0, z1):
    return Part.makeBox(x1 - x0, y1 - y0, z1 - z0, V(x0, y0, z0))


def cbox(cx, cy, cz, sx, sy, sz):
    """A box by centre and full size."""
    return box(cx - sx / 2, cx + sx / 2, cy - sy / 2, cy + sy / 2, cz - sz / 2, cz + sz / 2)


def rbox(x0, x1, y0, y1, z0, z1, r, edges="vertical", rt=None):
    """A box with rounded edges: the vertical ones, the top ones, or all of them."""
    b = box(x0, x1, y0, y1, z0, z1)
    along = {"vertical": 1, "y": 1, "x": 0, "z": 2}
    if edges in along:
        k = along[edges]
        es = [e for e in b.Edges if abs(e.Vertexes[0].Point[k] - e.Vertexes[1].Point[k]) > 1e-6]
    elif edges == "top":
        es = [e for e in b.Edges if all(abs(v.Point.y - y1) < 1e-6 for v in e.Vertexes)]
    elif edges == "vtop":
        es = [e for e in b.Edges if abs(e.Vertexes[0].Point.y - e.Vertexes[1].Point.y) > 1e-6]
        b = b.makeFillet(r, es)
        es = [e for e in b.Edges if all(abs(v.Point.y - y1) < 1e-6 for v in e.Vertexes)]
        return b.makeFillet(rt or r * 0.5, es)
    else:
        es = b.Edges
    return b.makeFillet(r, es)


def chamfer(shape, d, pick=None):
    """Breaks edges with a chamfer (full quality only: the lower LOD keeps them sharp)."""
    if not hi():
        return shape
    es = [e for e in shape.Edges if pick is None or pick(e)]
    return shape.makeChamfer(d, es)


def cyl(r, y0, y1, x=0.0, z=0.0):
    return Part.makeCylinder(r, y1 - y0, V(x, y0, z), V(0, 1, 0))


def cyl_ax(r, a, b):
    """A cylinder of radius r from point a to point b."""
    a, b = V(*a), V(*b)
    d = b - a
    return Part.makeCylinder(r, d.Length, a, d.normalize() if d.Length else V(0, 1, 0))


def cone(r0, r1, y0, y1, x=0.0, z=0.0):
    return Part.makeCone(r0, r1, y1 - y0, V(x, y0, z), V(0, 1, 0))


def cone_ax(r0, r1, a, b):
    a, b = V(*a), V(*b)
    d = b - a
    return Part.makeCone(r0, r1, d.Length, a, d.normalize())


def sphere(r, c=(0, 0, 0)):
    return Part.makeSphere(r, V(*c))


def ellipsoid(rx, ry, rz, c=(0, 0, 0)):
    s = Part.makeSphere(1.0)
    m = App.Matrix()
    m.scale(rx, ry, rz)
    s = s.transformGeometry(m)
    s.translate(V(*c))
    return s


def torus(R, r, c=(0, 0, 0), axis=(0, 1, 0)):
    return Part.makeTorus(R, r, V(*c), V(*axis))


def rot(shape, axis, deg, c=(0, 0, 0)):
    s = shape.copy()
    s.rotate(V(*c), V(*axis), deg)
    return s


def move(shape, x=0.0, y=0.0, z=0.0):
    s = shape.copy()
    s.translate(V(x, y, z))
    return s


def scaled(shape, sx, sy, sz, c=(0, 0, 0)):
    s = shape.copy()
    s.translate(V(-c[0], -c[1], -c[2]))
    m = App.Matrix()
    m.scale(sx, sy, sz)
    s = s.transformGeometry(m)
    s.translate(V(*c))
    return s


def tube(points, r):
    """A round tube along a smooth curve through `points`."""
    pts = [V(*p) for p in points]
    if len(pts) == 2:
        path = Part.Wire(Part.makeLine(pts[0], pts[1]))
    else:
        bs = Part.BSplineCurve()
        bs.interpolate(pts)
        path = Part.Wire(bs.toShape())
    t = path.Edges[0].tangentAt(path.Edges[0].FirstParameter)
    circle = Part.Wire(Part.makeCircle(r, pts[0], t))
    return path.makePipeShell([circle], True, True)


def prism(points_xz, y0, y1):
    """A vertical prism over a polygon in the floor plane (x, z)."""
    w = Part.makePolygon([V(x, y0, z) for x, z in points_xz] + [V(points_xz[0][0], y0, points_xz[0][1])])
    return Part.Face(w).extrude(V(0, y1 - y0, 0))


def extrude_xy(points_xy, z0, z1):
    """A prism over a polygon in a side plane (x, y), extruded along z."""
    w = Part.makePolygon([V(x, y, z0) for x, y in points_xy] + [V(points_xy[0][0], points_xy[0][1], z0)])
    return Part.Face(w).extrude(V(0, 0, z1 - z0))


def spline_prism_xz(points_xz, y0, y1):
    """A vertical prism over a smooth closed outline in the floor plane."""
    bs = Part.BSplineCurve()
    bs.interpolate([V(x, y0, z) for x, z in points_xz], PeriodicFlag=True)
    return Part.Face(Part.Wire(bs.toShape())).extrude(V(0, y1 - y0, 0))


def loft(sections, solid=True, ruled=False):
    """A loft through closed sections, each a list of 3D points (a smooth closed spline through them)."""
    wires = []
    for pts in sections:
        bs = Part.BSplineCurve()
        bs.interpolate([V(*p) for p in pts], PeriodicFlag=True)
        wires.append(Part.Wire(bs.toShape()))
    return Part.makeLoft(wires, solid, ruled)


def fuse(*shapes):
    out = shapes[0]
    for s in shapes[1:]:
        out = out.fuse(s)
    return out.removeSplitter()


# ------------------------------------------------------------------ raw meshes

class Raw:
    """A raw triangle mesh: points and CCW (outward) triangles."""

    def __init__(self, pts=None, tris=None):
        self.pts = pts or []
        self.tris = tris or []

    def add(self, other):
        o = len(self.pts)
        self.pts += other.pts
        self.tris += [(a + o, b + o, c + o) for a, b, c in other.tris]
        return self

    def moved(self, x=0.0, y=0.0, z=0.0):
        return Raw([(p[0] + x, p[1] + y, p[2] + z) for p in self.pts], list(self.tris))

    def scaled(self, sx, sy, sz, c=(0, 0, 0)):
        pts = [(c[0] + (x - c[0]) * sx, c[1] + (y - c[1]) * sy, c[2] + (z - c[2]) * sz) for x, y, z in self.pts]
        tris = list(self.tris) if sx * sy * sz > 0 else [(a, cc, b) for a, b, cc in self.tris]
        return Raw(pts, tris)

    def rotated_y(self, deg, c=(0, 0, 0)):
        a = math.radians(deg)
        ca, sa = math.cos(a), math.sin(a)
        out = []
        for x, y, z in self.pts:
            dx, dz = x - c[0], z - c[2]
            out.append((c[0] + dx * ca + dz * sa, y, c[2] - dx * sa + dz * ca))
        return Raw(out, list(self.tris))

    def rotated_x(self, deg, c=(0, 0, 0)):
        a = math.radians(deg)
        ca, sa = math.cos(a), math.sin(a)
        out = []
        for x, y, z in self.pts:
            dy, dz = y - c[1], z - c[2]
            out.append((x, c[1] + dy * ca - dz * sa, c[2] + dy * sa + dz * ca))
        return Raw(out, list(self.tris))


def lathe(profile, n, x=0.0, z=0.0, phase=0.0, radial=None):
    """
    A surface of revolution about the vertical axis through (x, z): `profile` is a list of (radius, y) from bottom to
    top; a radius of 0 closes the end. `radial(r, y, angle)` may bend the radius (flutes, fur).
    """
    pts, tris, rings = [], [], []
    for r, y in profile:
        if r <= 1e-9:
            rings.append([len(pts)])
            pts.append((x, y, z))
            continue
        ring = []
        for i in range(n):
            a = phase + 2 * math.pi * i / n
            rr = radial(r, y, a) if radial else r
            ring.append(len(pts))
            pts.append((x + rr * math.cos(a), y, z + rr * math.sin(a)))
        rings.append(ring)
    for k in range(len(rings) - 1):
        lo, up = rings[k], rings[k + 1]
        if len(lo) == 1 and len(up) == 1:
            continue
        if len(lo) == 1:
            for i in range(n):
                tris.append((lo[0], up[i], up[(i + 1) % n]))
        elif len(up) == 1:
            for i in range(n):
                tris.append((lo[i], up[0], lo[(i + 1) % n]))
        else:
            for i in range(n):
                a, b, c, d = lo[i], lo[(i + 1) % n], up[(i + 1) % n], up[i]
                tris.append((a, c, b))
                tris.append((a, d, c))
    # Outward winding: with y up and angle growing from +x toward +z, (a, c, b) faces out.
    return Raw(pts, tris)


def orient(raw, a, b):
    """Moves a raw mesh built along +y from the origin (length 1) to run from point a to point b."""
    a, b = list(a), list(b)
    d = [b[i] - a[i] for i in range(3)]
    ln = math.sqrt(sum(x * x for x in d)) or 1.0
    y = [x / ln for x in d]
    h = [1.0, 0.0, 0.0] if abs(y[0]) < 0.9 else [0.0, 0.0, 1.0]
    x = [y[1] * h[2] - y[2] * h[1], y[2] * h[0] - y[0] * h[2], y[0] * h[1] - y[1] * h[0]]
    xl = math.sqrt(sum(v * v for v in x))
    x = [v / xl for v in x]
    z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]
    pts = [tuple(a[i] + px * x[i] + py * ln * y[i] + pz * z[i] for i in range(3)) for px, py, pz in raw.pts]
    return Raw(pts, list(raw.tris))


def ring(R, r, c, nu, nv, axis=(0, 1, 0)):
    """A raw torus of major radius R and tube radius r about `axis` through c."""
    prof = [(R + r * math.cos(2 * math.pi * j / nv), r * math.sin(2 * math.pi * j / nv)) for j in range(nv)]
    pts, tris = [], []
    for i in range(nu):
        a = 2 * math.pi * i / nu
        for rr, y in prof:
            pts.append((rr * math.cos(a), y, rr * math.sin(a)))
    for i in range(nu):
        for j in range(nv):
            a, b = i * nv + j, i * nv + (j + 1) % nv
            c2, d = ((i + 1) % nu) * nv + (j + 1) % nv, ((i + 1) % nu) * nv + j
            tris.append((a, b, c2))
            tris.append((a, c2, d))
    raw = Raw(pts, tris)
    return orient(raw.moved(0, 0.5, 0), (c[0] - axis[0] * 0.5, c[1] - axis[1] * 0.5, c[2] - axis[2] * 0.5), (c[0] + axis[0] * 0.5, c[1] + axis[1] * 0.5, c[2] + axis[2] * 0.5)) if axis != (0, 1, 0) else raw.moved(*c)


def uv_ball(rx, ry, rz, c, nu, nv, bump=None):
    """An ellipsoid as a UV sphere; `bump(theta, phi)` scales the radius (fur, lumps)."""
    prof = []
    for j in range(nv + 1):
        phi = -math.pi / 2 + math.pi * j / nv
        prof.append((math.cos(phi), math.sin(phi), phi))
    pts, tris, rings = [], [], []
    for (cr, sr, phi) in prof:
        if abs(cr) < 1e-9:
            rings.append([len(pts)])
            k = bump(0.0, phi) if bump else 1.0
            pts.append((c[0], c[1] + ry * sr * k, c[2]))
            continue
        ring = []
        for i in range(nu):
            th = 2 * math.pi * i / nu
            k = bump(th, phi) if bump else 1.0
            ring.append(len(pts))
            pts.append((c[0] + rx * cr * math.cos(th) * k, c[1] + ry * sr * k, c[2] + rz * cr * math.sin(th) * k))
        rings.append(ring)
    n = nu
    for k in range(len(rings) - 1):
        lo, up = rings[k], rings[k + 1]
        if len(lo) == 1:
            for i in range(n):
                tris.append((lo[0], up[i], up[(i + 1) % n]))
        elif len(up) == 1:
            for i in range(n):
                tris.append((lo[i], up[0], lo[(i + 1) % n]))
        else:
            for i in range(n):
                a, b, cc, d = lo[i], lo[(i + 1) % n], up[(i + 1) % n], up[i]
                tris.append((a, cc, b))
                tris.append((a, d, cc))
    return Raw(pts, tris)


# ------------------------------------------------------------------ the model

class Model:
    def __init__(self, era):
        self.era = era
        self.parts = []

    def part(self, name, pivot=(0, 0, 0), axis=None):
        p = {"name": name, "pivot": list(pivot), "prims": []}
        if axis:
            p["axis"] = list(axis)
        self.parts.append(p)
        model = self

        class Adder:
            def add(self_, shape, colour, smooth=None, ang=None, lin=None):
                model._add(p, shape, colour, smooth, ang, lin)
                return self_

        return Adder()

    def _add(self, p, shape, colour, smooth, ang, lin=None):
        c = hexc(colour) if isinstance(colour, str) else list(colour)
        if isinstance(shape, Raw):
            pts, tris = shape.pts, shape.tris
        else:
            ld, a = (lin or 0.006, ang or 0.5) if hi() else ((lin or 0.006) * 6, (ang or 0.5) * 3.0)
            m = MeshPart.meshFromShape(Shape=shape, LinearDeflection=ld, AngularDeflection=a, Relative=False)
            pts = [(v.x, v.y, v.z) for v in m.Points]
            tris = [tuple(f.PointIndices) for f in m.Facets]
        prim = {"color": c, "pos": [round(x, 5) for pt in pts for x in pt], "tri": [i for t in tris for i in t]}
        if smooth is not None:
            prim["crease"] = smooth
        p["prims"].append(prim)

    def write(self, path):
        assert len(self.parts) <= 16, f"{self.era}: {len(self.parts)} parts, at most 16"
        with open(path, "w") as f:
            json.dump({"era": self.era, "parts": self.parts}, f)
