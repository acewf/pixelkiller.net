import { describe, expect, it } from "vitest";
import { voxelShaders } from "../renderers/pixelKill";
import { UNIT_CUBE_STRIDE, UNIT_CUBE_VERTICES, unitCube, VOXEL } from "./voxel";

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
