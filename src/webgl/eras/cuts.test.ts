/**
 * The era models' baked cuts (meshes.ts `BakedCuts`): `public/models/eras/<name>.cuts.json`, which the director seeds its
 * pieces from instead of cutting a model on the page's main thread. Each file must be what `cutModel` cuts from the
 * shipped full-detail model now, so a model or a spec that changes without a fresh bake fails here.
 *
 * `npm run models:cuts` (BAKE=1) writes the files instead of checking them.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseGlb, type GlbPart } from "../assets/glb";
import { cutModel, decodeCuts, PIECE_FIELDS, type BakedCuts } from "./meshes";
import type { EraModel, EraPiece, VoxShape } from "./types";
import { MODEL as gamesys } from "./gamesys";
import { MODEL as ledger } from "./ledger";
import { MODEL as leoBurnett } from "./leo-burnett";
import { MODEL as mobbit } from "./mobbit";
import { MODEL as novabase } from "./novabase";
import { MODEL as nutriVentures } from "./nutri-ventures";
import { MODEL as pkage } from "./pkage";
import { MODEL as squareEnix } from "./square-enix";
import { MODEL as undrd } from "./undrd";

const BAKE = !!process.env.BAKE;
const MODELS: EraModel[] = [undrd, ledger, squareEnix, gamesys, nutriVentures, mobbit, leoBurnett, pkage, novabase];
const dir = "public/models/eras";

/** A model's cuts as a file: one piece a line, so a re-bake's diff reads piece by piece. */
function encode(spec: EraModel, byCut: [EraPiece[][], EraPiece[][]]): string {
  const parts: string[] = [];
  const shapes: VoxShape[] = [];
  const index = <T>(list: T[], x: T) => {
    if (!list.includes(x)) list.push(x);
    return list.indexOf(x);
  };
  const groups = byCut.map((groups) =>
    groups.map((pieces) => pieces.map((q) => [...q.pos, ...q.size, ...q.color, index(parts, q.part), index(shapes, q.shape)])),
  );
  const body = groups
    .map((g) => `    [\n${g.map((pieces) => `      [\n${pieces.map((row) => `        ${row.join(",")}`).join(",\n")}\n      ]`).join(",\n")}\n    ]`)
    .join(",\n");
  return `{\n  "model": ${JSON.stringify(spec.name)},\n  "parts": ${JSON.stringify(parts)},\n  "shapes": ${JSON.stringify(shapes)},\n  "cuts": [\n${body}\n  ]\n}\n`;
}

/** Equal pieces: the same parts, forms and gate points, every number within `tol`. */
function expectSame(got: EraPiece[][], want: EraPiece[][], tol: number, label: string) {
  expect(got.length, label).toBe(want.length);
  got.forEach((pieces, g) => {
    expect(pieces.length, `${label} group ${g}`).toBe(want[g].length);
    pieces.forEach((q, i) => {
      const w = want[g][i];
      const where = `${label} group ${g} piece ${i}`;
      expect([q.part, q.shape, q.at], where).toEqual([w.part, w.shape, w.at]);
      const a = [...q.pos, ...q.size, ...q.color];
      const b = [...w.pos, ...w.size, ...w.color];
      a.forEach((x, k) => expect(Math.abs(x - b[k]), `${where} field ${k}`).toBeLessThanOrEqual(tol));
    });
  });
}

const cellOf = (x: number) => Math.floor(x + 0.5);

/** The floor cells (`part:x,z`) the named parts' surfaces reach, sampled finer than a cell along every triangle. */
function meshCells(parts: readonly GlbPart[], names: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (const part of parts) {
    if (!names.includes(part.name)) continue;
    for (const { positions: P, indices: I } of part.primitives)
      for (let t = 0; t < I.length; t += 3) {
        const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3];
        const side = Math.max(Math.hypot(P[a] - P[b], P[a + 2] - P[b + 2]), Math.hypot(P[b] - P[c], P[b + 2] - P[c + 2]), Math.hypot(P[c] - P[a], P[c + 2] - P[a + 2]));
        const m = Math.max(1, Math.ceil(side / 0.1));
        for (let i = 0; i <= m; i++)
          for (let j = 0; j <= m - i; j++) {
            const k = m - i - j;
            out.add(`${part.name}:${cellOf((P[a] * i + P[b] * j + P[c] * k) / m)},${cellOf((P[a + 2] * i + P[b + 2] * j + P[c + 2] * k) / m)}`);
          }
      }
  }
  return out;
}

describe("the era models' baked cuts", () => {
  for (const spec of MODELS.filter((m) => m.cut.length)) {
    it(`${spec.name}: the file is the model cut now (${BAKE ? "writing it" : "npm run models:cuts re-bakes"})`, () => {
      const parts = parseGlb(readFileSync(`${dir}/${spec.name}.glb`));
      const fresh: [EraPiece[][], EraPiece[][]] = [cutModel(parts, spec, false), cutModel(parts, spec, true)];
      const file = `${dir}/${spec.name}.cuts.json`;
      if (BAKE) writeFileSync(file, encode(spec, fresh));
      const baked = JSON.parse(readFileSync(file, "utf8")) as BakedCuts;
      baked.cuts.flat().forEach((flat) => expect(flat.length % PIECE_FIELDS).toBe(0));
      const read = decodeCuts(baked, spec);
      expectSame(read[0], fresh[0], 1e-6, `${spec.name} from 900 px`);
      expectSame(read[1], fresh[1], 1e-6, `${spec.name} below 900 px`);
    });
  }

  // The cuts are baked from the full-detail model, and a session at the lower level of detail draws its other mesh: the
  // mesh pass gates a mesh cell by cell, so each piece that leaves (or lands) must stand where both meshes have matter.
  for (const spec of MODELS.filter((m) => m.cut.length)) {
    it(`${spec.name}: every piece stands in a cell where its part is drawn, at both levels of detail`, () => {
      const drawnCut = spec.cut.flatMap((g) => g.parts).filter((n) => spec.draw.includes(n));
      const hi = meshCells(parseGlb(readFileSync(`${dir}/${spec.name}.glb`)), drawnCut);
      const lo = meshCells(parseGlb(readFileSync(`${dir}/${spec.name}.lo.glb`)), drawnCut);
      const baked = decodeCuts(JSON.parse(readFileSync(`${dir}/${spec.name}.cuts.json`, "utf8")) as BakedCuts, spec);
      for (const q of baked.flat(2)) {
        if (q.at || !drawnCut.includes(q.part)) continue;
        const key = `${q.part}:${cellOf(q.pos[0])},${cellOf(q.pos[2])}`;
        expect(hi.has(key) && lo.has(key), key).toBe(true);
      }
      expect([...lo].sort()).toEqual([...hi].sort());
    });
  }

  it("reads a file that does not fit its spec as an error, so the director cuts the model itself", () => {
    const spec = undrd;
    const baked = JSON.parse(readFileSync(`${dir}/${spec.name}.cuts.json`, "utf8")) as BakedCuts;
    expect(() => decodeCuts(baked, { ...spec, name: "ledger" })).toThrow();
    expect(() => decodeCuts(baked, { ...spec, cut: [...spec.cut, ...spec.cut] })).toThrow();
    expect(() => decodeCuts({ ...baked, cuts: [[[1, 2, 3]], baked.cuts[1]] }, spec)).toThrow();
    expect(() => decodeCuts({ ...baked, parts: [] }, spec)).toThrow();
  });

  it("reads a stale or partial file as an error: a cut missing, or a group short of (or over) its count", () => {
    const spec = undrd;
    const baked = JSON.parse(readFileSync(`${dir}/${spec.name}.cuts.json`, "utf8")) as BakedCuts;
    const [wide, narrow] = baked.cuts;
    expect(() => decodeCuts({ ...baked, cuts: [wide] as unknown as BakedCuts["cuts"] }, spec)).toThrow(/cuts, not 2/);
    expect(() => decodeCuts({ ...baked, cuts: [wide, narrow, narrow] as unknown as BakedCuts["cuts"] }, spec)).toThrow(/cuts, not 2/);
    expect(() => decodeCuts({ ...baked, cuts: undefined as unknown as BakedCuts["cuts"] }, spec)).toThrow(/cuts, not 2/);
    // One piece dropped from the first group: a whole number of pieces, but not the spec's count.
    const short = [wide[0].slice(0, -PIECE_FIELDS), ...wide.slice(1)];
    expect(() => decodeCuts({ ...baked, cuts: [short, narrow] }, spec)).toThrow(/pieces, not/);
    const over = [[...narrow[0], ...narrow[0].slice(0, PIECE_FIELDS)], ...narrow.slice(1)];
    expect(() => decodeCuts({ ...baked, cuts: [wide, over] }, spec)).toThrow(/pieces, not/);
    // The spec's count changed since the bake.
    const recounted = spec.cut.map((g, i) => (i ? g : { ...g, count: [g.count[0] + 1, g.count[1]] as const }));
    expect(() => decodeCuts(baked, { ...spec, cut: recounted })).toThrow(/pieces, not/);
  });
});
