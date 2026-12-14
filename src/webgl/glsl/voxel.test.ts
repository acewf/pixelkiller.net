import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { voxelShaders } from "../renderers/pixelKill";
import { MORPH, MORPH_SEGMENTS, morphCube, UNIT_CUBE_STRIDE, UNIT_CUBE_VERTICES, unitCube, VOXEL } from "./voxel";

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const vertices = (data: Float32Array, floats: number) =>
  Array.from({ length: data.length / floats }, (_, i) => Array.from(data.subarray(i * floats, i * floats + floats)));

/** The kill's cube as pixelKill built it before it moved to unitCube(): position then normal. */
function previousKillCube(): number[][] {
  const faces = [
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  ];
  const out: number[][] = [];
  for (const [n, u, v] of faces) {
    for (const [a, b] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
      out.push([...[0, 1, 2].map((k) => n[k] * 0.5 + u[k] * a + v[k] * b), ...n]);
    }
  }
  return out;
}

describe("unitCube", () => {
  const cube = unitCube();
  const verts = vertices(cube, UNIT_CUBE_STRIDE / 4);

  it("has 36 vertices of position, normal and uv", () => {
    expect(UNIT_CUBE_VERTICES).toBe(36);
    expect(cube.length).toBe(36 * 8);
    expect(verts).toHaveLength(36);
  });

  it("is a unit cube centred on the origin, with outward unit normals and uvs in 0..1", () => {
    for (const v of verts) {
      const [x, y, z, nx, ny, nz, u, w] = v;
      for (const c of [x, y, z]) expect(Math.abs(c)).toBe(0.5);
      expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1, 9);
      // Outward: the vertex lies on the face the normal points out of.
      expect(dot([x, y, z], [nx, ny, nz])).toBeCloseTo(0.5, 9);
      for (const c of [u, w]) expect(c === 0 || c === 1).toBe(true);
    }
  });

  it("winds every triangle counter-clockwise seen from outside", () => {
    for (let t = 0; t < 12; t++) {
      const [a, b, c] = [0, 1, 2].map((i) => verts[t * 3 + i]);
      const p = (v: number[]): V3 => [v[0], v[1], v[2]];
      const n = cross(sub(p(b), p(a)), sub(p(c), p(a)));
      expect(dot(n, [a[3], a[4], a[5]])).toBeGreaterThan(0);
    }
  });

  it("gives pixelKill the same triangles it drew before", () => {
    expect(verts.map((v) => v.slice(0, 6))).toEqual(previousKillCube());
  });
});

describe("the shared lighting chunk", () => {
  it("defines the rotation, the face tones, the lit edge and the flash", () => {
    for (const fn of ["vec3 pkRot(", "float pkFaceTone(", "vec3 pkLitEdge(", "vec3 pkVoxelFlash("]) expect(VOXEL).toContain(fn);
  });

  it("carries the three tones and their backs", () => {
    for (const tone of ["0.92", "0.63", "0.39", "0.16", "0.30", "0.24"]) expect(VOXEL).toContain(tone);
  });

  it("is what the kill's voxels are lit with", () => {
    const { vertex } = voxelShaders();
    expect(vertex).toContain(VOXEL);
    expect(vertex).toContain("pkFaceTone(");
    expect(vertex).not.toMatch(/\bvec3 rot\(/);
  });
});

/** The TypeScript twin of `pkShape` (MORPH): a point of the subdivided cube on form `k`, and its normal. */
function shape(q: V3, n: V3, k: number): [V3, V3] {
  if (k > 3.5) return [[q[0], (q[1] + 0.5) * (0.5 - q[0]) - 0.5, q[2]], n[1] > 0.5 ? [Math.SQRT1_2, Math.SQRT1_2, 0] : n];
  if (k > 2.5) {
    const m = Math.max(Math.abs(q[0]), Math.abs(q[2]));
    const l = Math.max(Math.hypot(q[0], q[2]), 1e-5);
    const d = [(q[0] * m) / l, (q[2] * m) / l];
    return [[d[0], q[1], d[1]], Math.abs(n[1]) < 0.5 ? [d[0] * 2, 0, d[1] * 2] : n];
  }
  if (k > 0.5) {
    const r = k > 1.5 ? 0.5 : 0.17;
    const c = q.map((x) => Math.min(0.5 - r, Math.max(r - 0.5, x))) as V3;
    const d = sub(q, c);
    const l = Math.hypot(...d);
    const N = d.map((x) => x / l) as V3;
    return [c.map((x, i) => x + N[i] * r) as V3, N];
  }
  return [q, n];
}
/** The vertex shader's schedule: the leaving form fades to a cube by 0.4 of a flight, the landing one comes in from 0.6. */
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function morphAt(q: V3, n: V3, kA: number, kB: number, t: number): V3 {
  const mA = 1 - smooth(0, 0.4, t);
  const mB = smooth(0.6, 1, t);
  const [pa] = shape(q, n, kA);
  const [pb] = shape(q, n, kB);
  return q.map((x, i) => x + (pa[i] - x) * mA + (pb[i] - x) * mB) as V3;
}

describe("morphCube and the forms", () => {
  const mesh = morphCube();
  const verts = vertices(mesh, UNIT_CUBE_STRIDE / 4);
  const pos = (v: number[]): V3 => [v[0], v[1], v[2]];
  const nor = (v: number[]): V3 => [v[3], v[4], v[5]];

  it("is the unit cube cut into 4 x 4 quads a face, wound outward, with a face-wide uv", () => {
    expect(verts).toHaveLength(36 * MORPH_SEGMENTS * MORPH_SEGMENTS);
    for (const v of verts) {
      expect(dot(pos(v), nor(v))).toBeCloseTo(0.5, 9);
      expect(Math.max(...pos(v).map(Math.abs))).toBeCloseTo(0.5, 9);
      for (const c of [v[6], v[7]]) expect(c >= 0 && c <= 1).toBe(true);
    }
    for (let t = 0; t < verts.length / 3; t++) {
      const [a, b, c] = [0, 1, 2].map((i) => verts[t * 3 + i]);
      expect(dot(cross(sub(pos(b), pos(a)), sub(pos(c), pos(a))), nor(a))).toBeGreaterThan(0);
    }
  });

  it("bends it into a blob, a disc, a rounded box and a wedge, with unit normals", () => {
    for (const v of verts) {
      const [b, bn] = shape(pos(v), nor(v), 2);
      expect(Math.hypot(...b)).toBeCloseTo(0.5, 9);
      expect(dot(bn, b)).toBeCloseTo(0.5, 9);
      const [d, dn] = shape(pos(v), nor(v), 3);
      if (Math.abs(v[4]) < 0.5) expect(Math.hypot(d[0], d[2])).toBeCloseTo(0.5, 9);
      else expect(Math.hypot(d[0], d[2])).toBeLessThanOrEqual(0.5 + 1e-9);
      for (const k of [1, 2, 3, 4]) expect(Math.hypot(...shape(pos(v), nor(v), k)[1])).toBeCloseTo(1, 6);
      expect(Math.hypot(...dn)).toBeCloseTo(1, 6);
      const [w] = shape(pos(v), nor(v), 4);
      expect(w[1]).toBeLessThanOrEqual(0.5 - v[0] * 1 + 1e-9);
    }
  });

  it("leaves in its piece's form, is a cube mid-flight, and lands in the landing piece's form", () => {
    for (const [kA, kB] of [[2, 0], [0, 3], [3, 2], [1, 4], [2, 2]]) {
      for (const v of verts) {
        const q = pos(v);
        const n = nor(v);
        expect(morphAt(q, n, kA, kB, 0)).toEqual(shape(q, n, kA)[0]);
        for (const t of [0.4, 0.5, 0.6]) morphAt(q, n, kA, kB, t).forEach((x, i) => expect(x).toBeCloseTo(q[i], 12));
        morphAt(q, n, kA, kB, 1).forEach((x, i) => expect(x).toBeCloseTo(shape(q, n, kB)[0][i], 12));
      }
    }
  });

  it("is the shader's own: the same forms and schedule in MORPH and the era voxel pass, and none of it in the kill's", () => {
    expect(MORPH).toContain("vec3 pkShape(vec3 q, vec3 n, float k, out vec3 N)");
    for (const c of ["0.7071", "0.17", "0.5 - q.x"]) expect(MORPH).toContain(c);
    const src = readFileSync(new URL("../eras/voxelPass.ts", import.meta.url), "utf8");
    expect(src).toContain("mA = 1.0 - smoothstep(0.0, 0.4, t); mB = smoothstep(0.6, 1.0, t);");
    expect(src).toContain("${MORPH}");
    expect(voxelShaders().vertex).not.toContain("pkShape");
  });
});
