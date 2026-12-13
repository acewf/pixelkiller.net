import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DATUM, hexToRgb } from "../../theme/eras";
import { parseGlb } from "../assets/glb";
import { cubeTimes } from "./build";
import type { EraModel, EraPiece, Vox } from "./types";
import * as gamesysEra from "./gamesys";
import * as leoEra from "./leo-burnett";
import * as mobbitEra from "./mobbit";
import * as ledgerEra from "./ledger";
import { inOneCell, matterAt } from "./matter";
import { cutModel } from "./meshes";
import * as novabaseEra from "./novabase";
import * as nutriEra from "./nutri-ventures";
import * as pkageEra from "./pkage";
import * as squareEnixEra from "./square-enix";
import * as undrdEra from "./undrd";
import { ACC, band, datumVoxels, fillPair, inCells, pairUp, POOL, poolSeeds, poolSize, shares, SHAPES, STRIDE } from "./voxels";

/** An era's model cut as the director cuts it, from the shipped file. */
const cuts = new Map<string, EraPiece[][]>();
const cut = (spec: EraModel, narrow: boolean) => {
  const key = `${spec.name}:${narrow}`;
  if (!cuts.has(key)) cuts.set(key, cutModel(parseGlb(readFileSync(`public/models/eras/${spec.name}.glb`)), spec, narrow));
  return cuts.get(key)!;
};

const cellOf = (v: Vox) => [Math.floor(v.p[0] + 0.5), Math.floor(v.p[2] + 0.5)];
/** Where a piece sits inside its cell: the sign of its offset on each axis. */
const sideOf = (v: Vox) => cellOf(v).map((c, i) => Math.sign(Math.round((v.p[i * 2] - c) * 100)));

for (const narrow of [false, true]) {
  const { plan, body } = POOL[narrow ? "narrow" : "wide"];
  const undrd = undrdEra.undrdVoxels(narrow, cut(undrdEra.MODEL, narrow));
  const squareEnix = squareEnixEra.squareEnixVoxels(narrow, cut(squareEnixEra.MODEL, narrow));
  const [trainer, car] = leoEra.leoBurnettVoxels(narrow, cut(leoEra.MODEL, narrow));
  const datum = datumVoxels(narrow, DATUM.flight.map(hexToRgb));
  const objects: Record<string, Vox[]> = {
    datum,
    pkage: pkageEra.pkageVoxels(narrow, cut(pkageEra.MODEL, narrow)).inn,
    novabase: novabaseEra.novabaseVoxels(narrow, cut(novabaseEra.MODEL, narrow)).inn,
    "undrd, landing": undrd.inn,
    "undrd, leaving": undrd.out,
    ledger: ledgerEra.ledgerVoxels(narrow, cut(ledgerEra.MODEL, narrow)).inn,
    gamesys: gamesysEra.gamesysVoxels(narrow, cut(gamesysEra.MODEL, narrow)).inn,
    "gamesys, leaving": gamesysEra.gamesysVoxels(narrow, cut(gamesysEra.MODEL, narrow)).out,
    "nutri-ventures": nutriEra.nutriVoxels(narrow).inn,
    "square-enix, landing": squareEnix.inn,
    "square-enix, leaving": squareEnix.out,
    mobbit: mobbitEra.mobbitVoxels(narrow, cut(mobbitEra.MODEL, narrow)).inn,
    "leo-burnett, trainer": trainer,
    "leo-burnett, car": car,
  };
  /** Every hand-over down the page, and the Leo Burnett morph's two objects. */
  const handOvers: [string, Vox[], Vox[]][] = [
    ["floor to Undrd", datum, undrd.inn],
    ["Undrd to Ledger", undrd.out, objects.ledger],
    ["Ledger to Square Enix", objects.ledger, squareEnix.inn],
    ["Square Enix to Gamesys", squareEnix.out, objects.gamesys],
    ["Gamesys to Nutri-Ventures", objects["gamesys, leaving"], objects["nutri-ventures"]],
    ["Nutri-Ventures to Mobbit", objects["nutri-ventures"], objects.mobbit],
    ["Mobbit to Leo Burnett", objects.mobbit, trainer],
    ["Leo Burnett (car) to Pkage", car, objects.pkage],
    ["Leo Burnett (trainer) to Pkage", trainer, objects.pkage],
    ["Pkage to Novabase", objects.pkage, objects.novabase],
    ["Novabase to the floor", objects.novabase, datum],
  ];

  describe(`the pool ${narrow ? "below" : "from"} 900 px`, () => {
    it(`is ${plan + body} cubes, within the budget (${narrow ? 90 : 297})`, () => {
      expect(poolSize(narrow)).toBe(plan + body);
      expect(poolSize(narrow)).toBeLessThanOrEqual(narrow ? 90 : 297);
      expect(plan).toBe(narrow ? 36 : 81);
    });

    it("puts the plan's pieces first, in the same order in every object", () => {
      const reference = datum.slice(0, plan);
      for (const [name, cubes] of Object.entries(objects)) {
        cubes.slice(0, plan).forEach((v, k) => {
          expect(cellOf(v), `${name} piece ${k}`).toEqual(cellOf(reference[k]));
          expect(sideOf(v), `${name} piece ${k}`).toEqual(sideOf(reference[k]));
        });
      }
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
        expect(cubes.slice(0, plan).filter((v) => cellOf(v).join() !== "-1,1" && v.c === ACC), name).toEqual([]);
      }
    });

    it("describes every object as real matter: visible pieces within the cap, each in one floor cell, with a part and a form", () => {
      for (const [name, cubes] of Object.entries(objects)) {
        expect(cubes.length - plan, name).toBeLessThanOrEqual(body);
        for (const v of cubes) {
          // Nothing parked: no piece of size zero for a cube to grow out of or shrink into.
          expect(Math.min(...v.s), `${name} ${v.part}`).toBeGreaterThan(0.004);
          expect(inOneCell(v), `${name} ${v.part} at ${v.p.map((x) => x.toFixed(2))}`).toBe(true);
          expect(v.part, name).toBeTruthy();
          expect(Object.keys(SHAPES), name).toContain(v.k ?? "box");
        }
      }
      // The bare floor and the fallback are the plan's tiles alone; Undrd leaves with the bosses and the rim only.
      expect(datum).toHaveLength(plan);
      expect(undrd.out.length).toBeLessThan(undrd.inn.length);
      expect(new Set(undrd.out.map((v) => v.part))).toEqual(new Set(["boss", "rim", "vise"]));
      // With their models in, the eras fill the pool from them: the vise, the device, the dais's stones and relic, the
      // cabinet, the waiting room, the turntable and the product.
      for (const name of ["undrd, landing", "ledger", "square-enix, landing", "gamesys", "mobbit", "leo-burnett, trainer", "leo-burnett, car", "pkage", "novabase"])
        expect(objects[name].length, name).toBe(plan + body);
      // Pkage's artist cubes leave and land as themselves: fourteen whole cubes, each gated as one, and the player.
      const cubes = objects.pkage.filter((v) => v.part?.startsWith("artist"));
      expect(cubes).toHaveLength(14);
      for (const v of cubes) {
        expect(v.s).toEqual([0.78, 0.78, 0.78]);
        expect(v.at).toBeTruthy();
      }
      expect(objects.pkage.filter((v) => v.part === "player").length).toBe(body - 14);
      // Round bodies are round: Gamesys's bulbs are blobs.
      expect(objects.gamesys.filter((v) => v.part === "bulb").every((v) => v.k === "blob")).toBe(true);
    });

    it("gates Undrd's pieces where its shader gates the stock: every point of a piece in the cell of its gate", () => {
      for (const v of undrd.inn) {
        if (!v.at) continue;
        const want = [Math.floor(v.at[0] + 0.5), Math.floor(v.at[1] + 0.5)].join();
        for (const fx of [-0.45, 0, 0.45])
          for (const fz of [-0.45, 0, 0.45]) {
            const { gate } = undrdEra.stockAt(v.p[0] + fx * v.s[0], v.p[2] + fz * v.s[2]);
            expect([Math.floor(gate[0] + 0.5), Math.floor(gate[1] + 0.5)].join(), `${v.part} at ${v.p}`).toBe(want);
          }
      }
    });

    it("pairs every hand-over over the whole pool, every piece of both objects with at least one cube", () => {
      for (const [name, a, b] of handOvers) {
        const pairs = pairUp(a, b, narrow);
        expect(pairs, name).toHaveLength(poolSize(narrow));
        expect(Math.min(...shares(pairs, 0, a.length)), name).toBeGreaterThanOrEqual(1);
        expect(Math.min(...shares(pairs, 1, b.length)), name).toBeGreaterThanOrEqual(1);
        // Plan to plan, and orange only to orange.
        for (let i = 0; i < plan; i++) expect(pairs[i], name).toEqual([i, i]);
        for (const [i, j] of pairs.slice(plan)) {
          if (i < plan) expect(a[i].c, `${name}: an orange tile lent`).not.toBe(ACC);
          if (j < plan) expect(b[j].c, `${name}: an orange tile lent`).not.toBe(ACC);
        }
      }
    });

    it("lands and lets go of each Pkage artist cube as one cube, never several merging or splitting", () => {
      for (const [name, a, b] of handOvers) {
        const pairs = pairUp(a, b, narrow);
        const one = (o: Vox[], end: 0 | 1) => shares(pairs, end, o.length).filter((_, k) => o[k].part?.startsWith("artist"));
        if (b === objects.pkage) expect(one(b, 1), name).toEqual(Array(14).fill(1));
        if (a === objects.pkage) expect(one(a, 0), name).toEqual(Array(14).fill(1));
      }
    });

    it("conserves matter in every frame of every hand-over: pieces at rest plus cubes in the air, less splits, plus merges", () => {
      for (const [name, a, b] of handOvers) {
        const pairs = pairUp(a, b, narrow);
        const splits = shares(pairs, 0, a.length).reduce((s, m) => s + m - 1, 0);
        const merges = shares(pairs, 1, b.length).reduce((s, m) => s + m - 1, 0);
        let last = matterAt(a, b, pairs, 0);
        expect(last, name).toEqual({ restA: a.length, flying: 0, restB: 0, splits: 0, merges: 0 });
        for (let f = 1; f <= 600; f++) {
          const h = f / 600;
          const m = matterAt(a, b, pairs, h);
          expect(m.restA + m.flying + m.restB - m.splits + m.merges, `${name} at h ${h}`).toBe(a.length);
          // Splits and merges are only ever logged forward: a piece goes, or lands, once.
          expect(m.splits, name).toBeGreaterThanOrEqual(last.splits);
          expect(m.merges, name).toBeGreaterThanOrEqual(last.merges);
          // Every cube in the air left a piece that is gone from the object, and every piece that is gone left cubes.
          const gone = a.length - m.restA;
          expect(m.flying + m.restB - m.merges >= gone || m.restB > 0, name).toBe(true);
          last = m;
        }
        expect(last, name).toEqual({ restA: 0, flying: 0, restB: b.length, splits, merges });
      }
    });

    it("loads a hand-over as 34 floats a cube: both ends, the floor's times, both forms and both shares", () => {
      const a = datum;
      const b = undrd.inn;
      const pairs = pairUp(a, b, narrow);
      const seeds = poolSeeds(pairs.length);
      const out = new Float32Array(pairs.length * STRIDE);
      expect(fillPair(a, b, pairs, seeds, out)).toBe(pairs.length);
      expect(STRIDE).toBe(34);
      const ma = shares(pairs, 0, a.length);
      const mb = shares(pairs, 1, b.length);
      pairs.forEach(([i, j], k) => {
        const o = k * STRIDE;
        expect([...out.subarray(o, o + 3)]).toEqual([...Float32Array.from(a[i].p)]);
        expect([...out.subarray(o + 9, o + 12)]).toEqual([...Float32Array.from(b[j].s)]);
        expect([...out.subarray(o + 21, o + 24)]).toEqual([...Float32Array.from(b[j].c)]);
        const t = cubeTimes(a[i].at ?? [a[i].p[0], a[i].p[2]], b[j].at ?? [b[j].p[0], b[j].p[2]]);
        expect(out[o + 28]).toBeCloseTo(t[0], 6);
        expect(out[o + 29]).toBeCloseTo(t[1], 6);
        expect(out[o + 30]).toBe(SHAPES[a[i].k ?? "box"]);
        expect(out[o + 31]).toBe(SHAPES[b[j].k ?? "box"]);
        expect(out[o + 32]).toBe(ma[i]);
        expect(out[o + 33]).toBe(mb[j]);
      });
    });
  });
}

describe("the cutters", () => {
  const make = (x0: number, x1: number, z0: number, z1: number): Vox => ({ p: [(x0 + x1) / 2, 0.1, (z0 + z1) / 2], s: [x1 - x0, 0.2, z1 - z0], c: [1, 1, 1], f: [1, 1, 1] });
  it("inCells cuts a box at the cell lines and keeps its volume; other forms stay whole", () => {
    const v = make(-0.8, 1.7, 0.2, 0.9);
    const cut = inCells([v]);
    expect(cut.every(inOneCell)).toBe(true);
    expect(cut.reduce((s, q) => s + q.s[0] * q.s[2], 0)).toBeCloseTo(2.5 * 0.7, 9);
    expect(inCells([{ ...v, k: "blob" }])).toHaveLength(1);
  });
  it("band tiles a square band, cut at the cell lines, or gated as one with `gate`", () => {
    const pieces = band(1.5, 1.9, 0.3, 2, make);
    expect(pieces.every(inOneCell)).toBe(true);
    expect(pieces.reduce((s, q) => s + q.s[0] * q.s[2], 0)).toBeCloseTo(3.8 * 3.8 - 9, 6);
    expect(band(1.4, 2.2, 0.3, 1, make, 1.85).every((q) => q.at && (Math.abs(q.at[0]) === 1.85 || Math.abs(q.at[1]) === 1.85))).toBe(true);
  });
});
