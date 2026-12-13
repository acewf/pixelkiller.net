import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { inOneCell } from "../eras/matter";
import type { EraPiece } from "../eras/types";
import { parseGlb, type GlbPart } from "./glb";
import { SHAPE_CAP, voxelize } from "./voxelize";

const load = (era: string) => parseGlb(readFileSync(join(process.cwd(), "public/models/eras", `${era}.glb`)));
const ledger = load("ledger");
const SHAPES = ["box", "slab", "rod", "round", "blob", "disc", "wedge"];

/** Every vertex and every triangle's centre of the parts, each inside some piece. */
function uncovered(parts: readonly GlbPart[], pieces: readonly EraPiece[]): number {
  const inside = (p: number[]) => pieces.some((q) => [0, 1, 2].every((a) => Math.abs(p[a] - q.pos[a]) <= q.size[a] / 2 + 1e-5));
  let miss = 0;
  for (const part of parts)
    for (const pr of part.primitives) {
      const P = pr.positions;
      for (let i = 0; i < P.length; i += 3) if (!inside([P[i], P[i + 1], P[i + 2]])) miss++;
      for (let t = 0; t < pr.indices.length; t += 3) {
        const [a, b, c] = [pr.indices[t] * 3, pr.indices[t + 1] * 3, pr.indices[t + 2] * 3];
        if (!inside([0, 1, 2].map((k) => (P[a + k] + P[b + k] + P[c + k]) / 3))) miss++;
      }
    }
  return miss;
}

const asVox = (p: EraPiece) => ({ p: p.pos, s: p.size, c: p.color, f: p.color, at: p.at });

describe("voxelize, on the Ledger model", () => {
  for (const count of [216, 54])
    it(`cuts exactly ${count} pieces, each in one floor cell, covering the whole mesh`, () => {
      const pieces = voxelize(ledger, { count, exact: true });
      expect(pieces).toHaveLength(count);
      expect(pieces.filter((p) => !inOneCell(asVox(p)))).toEqual([]);
      expect(uncovered(ledger, pieces)).toBe(0);
      for (const p of pieces) {
        expect(Math.min(...p.size)).toBeGreaterThan(0);
        expect(ledger.map((q) => q.name)).toContain(p.part);
        expect(SHAPES).toContain(p.shape);
      }
    });

  it("without exact, stays at or under the count and still covers the mesh", () => {
    const pieces = voxelize(ledger, { count: 216 });
    expect(pieces.length).toBeLessThanOrEqual(216);
    expect(pieces.length).toBeGreaterThan(100);
    expect(uncovered(ledger, pieces)).toBe(0);
  });

  it("takes the colours of the surface it is cut from", () => {
    const pieces = voxelize(ledger, { count: 216, exact: true, parts: ["button"] });
    const hex = new Set(pieces.map((p) => p.color.map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("")));
    expect([...hex].some((h) => ["b79cff", "5cf2b8", "141120"].includes(h))).toBe(true);
    expect(pieces.every((p) => p.part === "button")).toBe(true);
  });

  it("gates a part as a whole where asked", () => {
    const pieces = voxelize(ledger, { count: 54, exact: true, parts: ["button"], gate: () => [0, 3] });
    expect(pieces.every((p) => p.at?.[0] === 0 && p.at?.[1] === 3)).toBe(true);
  });
});

describe("voxelize, forms", () => {
  it("reads round bodies as round forms and the slab's flat pieces as boxes", () => {
    const critters = load("nutri-ventures");
    const round = voxelize(critters, { count: 54, exact: true }).filter((p) => ["round", "blob", "disc"].includes(p.shape));
    expect(round.length).toBeGreaterThan(54 / 3);
    const flat = voxelize(ledger, { count: 54, exact: true, parts: ["case"] }).filter((p) => ["box", "slab", "rod"].includes(p.shape));
    expect(flat.length).toBeGreaterThan(54 / 2);
  });
});

describe("voxelize, coarse cuts (below 900 px)", () => {
  const hex = (p: EraPiece) => p.color.map((c) => Math.round(c * 255).toString(16).padStart(2, "0")).join("");
  const leo = load("leo-burnett");
  const gamesys = load("gamesys");

  it("gives a coarse piece the colour covering most of its surface, not a small detail's accent", () => {
    // The turntable's rim carries sixteen small yellow and pink ticks; its pieces are the platter's and rim's greys.
    const table = voxelize(leo, { count: 26, exact: true, parts: ["turntable"] });
    expect(table.filter((p) => ["ffe600", "ff5c8a"].includes(hex(p)))).toEqual([]);
  });

  it("keeps a coarse piece as thin as the matter it holds, and never curves one larger than the cap", () => {
    for (const [parts, names, count] of [[leo, ["turntable"], 26], [gamesys, ["bezel"], 32], [leo, ["car", "wheel fl", "wheel fr", "wheel rl", "wheel rr"], 28]] as const) {
      const pieces = voxelize(parts, { count, exact: true, parts: names });
      for (const p of pieces) if (["round", "blob", "disc", "wedge"].includes(p.shape)) expect(Math.max(...p.size), `${names[0]} ${p.shape}`).toBeLessThanOrEqual(SHAPE_CAP);
      // The table and the bezel are low: no piece of them stands as a column.
      if (names[0] !== "car") for (const p of pieces) expect(p.size[1], names[0]).toBeLessThanOrEqual(0.2);
    }
  });
});
