import { describe, expect, it } from "vitest";
import { DATUM, ERAS, hexToRgb } from "../../theme/eras";
import { cubeTimes } from "./build";
import type { Vox } from "./types";
import { gamesysVoxels } from "./gamesys";
import { ledgerVoxels } from "./ledger";
import { nutriVoxels } from "./nutri-ventures";
import { undrdVoxels } from "./undrd";
import { ACC, datumVoxels, fillPair, POOL, poolSeeds, poolSize, STRIDE } from "./voxels";

const cellOf = (v: Vox) => [Math.floor(v.p[0] + 0.5), Math.floor(v.p[2] + 0.5)];
/** Where a piece sits inside its cell: the sign of its offset on each axis. */
const sideOf = (v: Vox) => cellOf(v).map((c, i) => Math.sign(Math.round((v.p[i * 2] - c) * 100)));
const sized = (v: Vox) => v.s.some((s) => s > 0);

for (const narrow of [false, true]) {
  const { plan, body } = POOL[narrow ? "narrow" : "wide"];
  const undrd = undrdVoxels(narrow);
  const objects: Record<string, Vox[]> = {
    datum: datumVoxels(narrow, DATUM.flight.map(hexToRgb)),
    "fallback (ledger)": datumVoxels(narrow, ERAS.ledger.flight.map(hexToRgb), 3),
    "undrd, landing": undrd.inn,
    "undrd, leaving": undrd.out,
    ledger: ledgerVoxels(narrow).inn,
    gamesys: gamesysVoxels(narrow).inn,
    "nutri-ventures": nutriVoxels(narrow).inn,
  };

  describe(`the pool ${narrow ? "below" : "from"} 900 px`, () => {
    it(`is ${plan + body} cubes, within the budget (${narrow ? 96 : 300})`, () => {
      expect(poolSize(narrow)).toBe(plan + body);
      expect(poolSize(narrow)).toBeLessThanOrEqual(narrow ? 96 : 300);
      expect(plan).toBe(narrow ? 36 : 81);
      for (const [name, cubes] of Object.entries(objects)) expect(cubes, name).toHaveLength(plan + body);
    });

    it("puts the plan's pieces first, in the same order in every object", () => {
      const reference = objects.datum.slice(0, plan);
      for (const [name, cubes] of Object.entries(objects)) {
        cubes.slice(0, plan).forEach((v, k) => {
          expect(cellOf(v), `${name} piece ${k}`).toEqual(cellOf(reference[k]));
          expect(sideOf(v), `${name} piece ${k}`).toEqual(sideOf(reference[k]));
        });
      }
      // Nine squares, each cut n x n.
      expect(new Set(reference.map((v) => cellOf(v).join())).size).toBe(9);
    });

    it("keeps the orange cell's pieces orange, at rest and in the air, in every object", () => {
      for (const [name, cubes] of Object.entries(objects)) {
        const orange = cubes.slice(0, plan).filter((v) => cellOf(v).join() === "-1,1");
        expect(orange, name).toHaveLength(plan / 9);
        for (const v of orange) {
          expect(v.c, name).toEqual(ACC);
          expect(v.f, name).toEqual(ACC);
        }
        // And no other piece is.
        expect(cubes.slice(0, plan).filter((v) => cellOf(v).join() !== "-1,1" && v.c === ACC), name).toEqual([]);
      }
    });

    it("keeps every body within the cap, and parks the cubes it does not need at size zero", () => {
      const counts = Object.fromEntries(Object.entries(objects).map(([name, cubes]) => [name, cubes.slice(plan).filter(sized).length]));
      for (const n of Object.values(counts)) expect(n).toBeLessThanOrEqual(body);
      // The bare floor and the fallback have no body; Undrd lands with its stock and leaves with the rim only (swarf at size zero).
      expect(counts.datum).toBe(0);
      expect(counts["fallback (ledger)"]).toBe(0);
      expect(counts["undrd, landing"]).toBe(narrow ? 52 : 216);
      expect(counts["undrd, leaving"]).toBe(narrow ? 32 : 64);
      // Markings are not bodies: the bare floor's squares are at size zero, Undrd's bosses are not.
      expect(objects.datum.slice(0, plan).some(sized)).toBe(false);
      expect(undrd.inn.slice(0, plan).every(sized)).toBe(true);
    });

    it("loads a hand-over as 30 floats a cube, with the times the floor's presence rule uses", () => {
      const n = poolSize(narrow);
      const seeds = poolSeeds(n);
      const out = new Float32Array(n * STRIDE);
      const a = objects.datum;
      const b = undrd.inn;
      fillPair(a, b, seeds, out);
      expect(STRIDE).toBe(30);
      for (let k = 0; k < n; k += 5) {
        const o = k * STRIDE;
        expect([...out.subarray(o, o + 3)]).toEqual([...Float32Array.from(a[k].p)]);
        expect([...out.subarray(o + 9, o + 12)]).toEqual([...Float32Array.from(b[k].s)]);
        expect([...out.subarray(o + 21, o + 24)]).toEqual([...Float32Array.from(b[k].c)]);
        const t = cubeTimes([a[k].p[0], a[k].p[2]], [b[k].p[0], b[k].p[2]]);
        expect(out[o + 28]).toBeCloseTo(t[0], 6);
        expect(out[o + 29]).toBeCloseTo(t[1], 6);
      }
    });
  });
}
