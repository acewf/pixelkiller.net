import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseGlb, toEraMesh } from "./glb";

const dir = join(process.cwd(), "public/models/eras");
const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
const undrd = parseGlb(readFileSync(join(dir, "undrd.glb")));

describe("parseGlb, on the Undrd model", () => {
  it("reads every named part, in order, with every triangle", () => {
    expect(undrd.map((p) => p.name)).toEqual(manifest.models.undrd.parts);
    const tris = undrd.reduce((n, p) => n + p.primitives.reduce((m, pr) => m + pr.indices.length / 3, 0), 0);
    expect(tris).toBe(manifest.models.undrd.files.hi.triangles);
  });

  it("dequantises into world units: the cutter's tip on the floor, the stock 5 wide and 0.36 tall", () => {
    const extent = (name: string) => {
      const P = undrd.find((p) => p.name === name)!.primitives.flatMap((pr) => [...pr.positions]);
      return [0, 1, 2].map((a) => [Math.min(...P.filter((_, i) => i % 3 === a)), Math.max(...P.filter((_, i) => i % 3 === a))]);
    };
    const mill = extent("endmill");
    expect(mill[1][0]).toBeCloseTo(0, 3);
    expect(mill[0][1] - mill[0][0]).toBeCloseTo(0.18, 2);
    const stock = extent("stock");
    expect(stock[0][0]).toBeCloseTo(-2.5, 3);
    expect(stock[0][1]).toBeCloseTo(2.5, 3);
    expect(stock[1][1]).toBeCloseTo(0.36, 3);
  });

  it("gives unit normals, sRGB colours and in-range indices", () => {
    for (const part of undrd)
      for (const pr of part.primitives) {
        for (let i = 0; i < pr.normals.length; i += 3) expect(Math.hypot(pr.normals[i], pr.normals[i + 1], pr.normals[i + 2])).toBeCloseTo(1, 2);
        for (const c of pr.color) {
          expect(c).toBeGreaterThanOrEqual(0);
          expect(c).toBeLessThanOrEqual(1);
        }
        expect(Math.max(...pr.indices)).toBeLessThan(pr.positions.length / 3);
      }
    // The accent band keeps the accent, through the linear factor and back.
    const band = undrd.find((p) => p.name === "spindle")!.primitives.map((pr) => pr.color.map((c) => Math.round(c * 255)).join());
    expect(band).toContain("255,91,55");
  });

  it("carries the spinning parts' pivot and axis", () => {
    const mill = undrd.find((p) => p.name === "endmill")!;
    expect(mill.pivot).toEqual([0, 0, 0]);
    expect(mill.axis).toEqual([0, 1, 0]);
  });

  it("flattens to the era stage's mesh: non-indexed, a colour and a part per vertex", () => {
    const { mesh, parts } = toEraMesh(undrd);
    const n = manifest.models.undrd.files.hi.triangles * 3;
    expect(mesh.positions.length).toBe(n * 3);
    expect(mesh.normals.length).toBe(n * 3);
    expect(mesh.colors.length).toBe(n * 3);
    expect(mesh.parts!.length).toBe(n);
    expect(parts).toEqual(undrd.map((p) => p.name));
    expect(Math.max(...mesh.parts!)).toBe(parts.length - 1);
  });
});

describe("parseGlb, outside its subset", () => {
  const glb = (json: object) => {
    const text = new TextEncoder().encode(JSON.stringify(json).padEnd(Math.ceil(JSON.stringify(json).length / 4) * 4, " "));
    const out = new Uint8Array(12 + 8 + text.length + 8);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546c67, true);
    dv.setUint32(4, 2, true);
    dv.setUint32(8, out.length, true);
    dv.setUint32(12, text.length, true);
    dv.setUint32(16, 0x4e4f534a, true);
    out.set(text, 20);
    dv.setUint32(20 + text.length, 0, true);
    dv.setUint32(24 + text.length, 0x004e4942, true);
    return out;
  };

  it("refuses a file that is not a glb", () => expect(() => parseGlb(new Uint8Array(32))).toThrow(/not a glb/));
  it("refuses a decoder it does not ship", () =>
    expect(() => parseGlb(glb({ asset: { version: "2.0" }, extensionsRequired: ["KHR_draco_mesh_compression"], scenes: [{ nodes: [] }] }))).toThrow(/KHR_draco/));
});
