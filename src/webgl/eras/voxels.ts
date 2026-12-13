/**
 * The hand-over's cubes (spec #28, 3.2; #35). One pool of cubes (297, or 90 below 900 px) flies every hand-over. Each
 * object is a list of real pieces (types.ts, `EraVoxels`): the plan's pieces first, then its body, none parked. A
 * hand-over pairs the two lists over the pool (`pairUp`): plan to plan, body to body in order of angle round the plan,
 * so neighbours fly to neighbours; where the counts differ, a piece several cubes leave splits into them in the air,
 * and a piece several cubes land on is made by them merging.
 *
 * The cube program is its own chunk (voxelPass.ts). The cutters eras build their pieces with (`strip`, `band`,
 * `inCells`, `toVox`) live here, in the director's chunk, so the era chunks share one copy.
 *
 * One instance buffer holds the hand-over in flight: each cube's rest place and size in the object leaving (A) and the
 * one arriving (B), its four colours, a seed, its two times, its two forms and how many cubes share each end (34
 * floats). The buffer is rebuilt only when a different hand-over starts; a cube's place is then a function of `h`
 * alone, so the flight scrubs and reverses. The cubes are drawn on a subdivided unit cube bent into each piece's form
 * (glsl/voxel's `MORPH`) and lit with the lighting the kill shares, in the floor's camera, tested against the depth
 * the floor wrote. A second instance buffer carries an era's own cubes (the Gamesys win, Undrd's chips), placed by its
 * script frame by frame.
 */
import { BASE, hexToRgb, type Hex, type Rgb } from "@/theme/eras";
import { createRng, type Rng } from "../scene/random";
import { cubeTimes } from "./build";
import { TILE } from "./floor";
import type { EraPiece, V3, Vox, VoxShape } from "./types";

/** Floats per cube: A and B rest (place, size), colours at rest and in flight at both ends, seed, two times, two forms, two shares. */
export const STRIDE = 34;
/** The pool: plan pieces and the most body an object may have, from 900 px up and below. */
export const POOL = { wide: { plan: 81, body: 216 }, narrow: { plan: 36, body: 54 } } as const;
export const poolSize = (narrow: boolean) => POOL[narrow ? "narrow" : "wide"].plan + POOL[narrow ? "narrow" : "wide"].body;

/** The forms as the shader numbers them (glsl/voxel `MORPH`). */
export const SHAPES: Record<VoxShape, number> = { box: 0, slab: 0, rod: 0, round: 1, blob: 2, disc: 3, wedge: 4 };

/** The orange accent: the orange cell's pieces are this colour in every object, at rest and in the air. */
export const ACC: Rgb = hexToRgb(BASE.accent);

export const rgbs = (list: readonly Hex[]): Rgb[] => list.map(hexToRgb);

/** What an object's builder needs: the cut, and a seeded generator so an object is the same on every mount. */
export interface VoxelKit {
  narrow: boolean;
  /** Pieces along a plan square's side: 3, or 2 below 900 px. */
  n: number;
  /** Body pieces are this many times longer below 900 px (fewer, larger cubes). */
  q: number;
  r: Rng;
  pick<T>(list: readonly T[]): T;
}

export function createKit(narrow: boolean, seed: number): VoxelKit {
  const r = createRng(seed);
  return { narrow, n: narrow ? 2 : 3, q: narrow ? 2 : 1, r, pick: (list) => list[Math.floor(r() * list.length)] };
}

/**
 * The plan's nine squares as n x n pieces each, always in the same order (row by row from the back left, each
 * square's pieces row by row). `width` is a square's side, `height` the pieces' height, `y` their centre. The
 * orange cell's pieces are orange.
 */
export function planPieces(
  kit: VoxelKit,
  width: number,
  height: number,
  y: number,
  colour: (cx: number, cz: number) => Rgb,
  flight: readonly Rgb[],
): Vox[] {
  const { n } = kit;
  const out: Vox[] = [];
  for (let cz = 0; cz < 3; cz++)
    for (let cx = 0; cx < 3; cx++)
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const orange = cx === 0 && cz === 2;
          const p: V3 = [cx - 1 + ((i + 0.5) / n - 0.5) * width, y, cz - 1 + ((j + 0.5) / n - 0.5) * width];
          out.push({ p, s: [width / n, height, width / n], c: orange ? ACC : colour(cx, cz), f: orange ? ACC : kit.pick(flight), k: "slab" });
        }
  return out;
}

/** Where a span crosses the floor's cell lines (x = k + 0.5): its ends and every line between. */
function cellCuts(lo: number, hi: number): number[] {
  const out = [lo];
  for (let c = Math.floor(lo - 0.5) + 1.5; c < hi - 1e-6; c++) if (c > lo + 1e-6) out.push(c);
  return [...out, hi];
}

/** Builds a piece from its footprint (x0..x1, z0..z1). */
export type Footprint = (x0: number, x1: number, z0: number, z1: number) => Vox;

/**
 * A rectangle cut at the floor's cell lines along `u` (x when `alongX`, else z), each part into pieces about `len`
 * long, and `across` pieces the other way (not cut there: give `at` to gate pieces that cross a cell line as a part).
 */
export function strip(u0: number, u1: number, w0: number, w1: number, len: number, across: number, alongX: boolean, make: Footprint, at?: (u: number) => [number, number]): Vox[] {
  const cuts = cellCuts(u0, u1);
  const out: Vox[] = [];
  for (let i = 1; i < cuts.length; i++) {
    const m = Math.max(1, Math.round((cuts[i] - cuts[i - 1]) / len));
    for (let k = 0; k < m; k++)
      for (let j = 0; j < across; j++) {
        const a0 = cuts[i - 1] + ((cuts[i] - cuts[i - 1]) * k) / m;
        const a1 = cuts[i - 1] + ((cuts[i] - cuts[i - 1]) * (k + 1)) / m;
        const b0 = w0 + ((w1 - w0) * j) / across;
        const b1 = w0 + ((w1 - w0) * (j + 1)) / across;
        const v = alongX ? make(a0, a1, b0, b1) : make(b0, b1, a0, a1);
        if (at) v.at = at((a0 + a1) / 2);
        out.push(v);
      }
  }
  return out;
}

/**
 * A square band round the plan from `r0` to `r1`: its four sides as strips (the near and far ones take the corners),
 * pieces about `len` long and `across` wide. With `gate`, every piece is gated at that distance out from the plan's
 * centre, on its own line (a band that crosses a cell line goes as one).
 */
export function band(r0: number, r1: number, len: number, across: number, make: Footprint, gate?: number): Vox[] {
  return [-1, 1].flatMap((sg) => {
    const w: [number, number] = sg < 0 ? [-r1, -r0] : [r0, r1];
    return [
      ...strip(-r1, r1, w[0], w[1], len, across, true, make, gate ? (u) => [u, sg * gate] : undefined),
      ...strip(-r0, r0, w[0], w[1], len, across, false, make, gate ? (u) => [sg * gate, u] : undefined),
    ];
  });
}

/**
 * Cuts every box (a block, a slab, a rod) at the floor's cell lines, so each piece lies in one cell and the floor lets
 * go of exactly the pieces whose cubes leave. Pieces of other forms, and those gated as a whole part (`at`), stay.
 */
export function inCells(list: readonly Vox[]): Vox[] {
  return list.flatMap((v) => {
    if (v.at || SHAPES[v.k ?? "box"]) return [v];
    const xs = cellCuts(v.p[0] - v.s[0] / 2, v.p[0] + v.s[0] / 2);
    const zs = cellCuts(v.p[2] - v.s[2] / 2, v.p[2] + v.s[2] / 2);
    const out: Vox[] = [];
    for (let i = 1; i < xs.length; i++)
      for (let j = 1; j < zs.length; j++)
        out.push({ ...v, p: [(xs[i - 1] + xs[i]) / 2, v.p[1], (zs[j - 1] + zs[j]) / 2], s: [xs[i] - xs[i - 1], v.s[1], zs[j] - zs[j - 1]] });
    return out;
  });
}

/** Turns pieces (a voxelised mesh's, or an era's own) into an object's pieces, each with a flight colour from `flight`. */
export const toVox = (pieces: readonly EraPiece[], kit: VoxelKit, flight: readonly Rgb[]): Vox[] =>
  pieces.map((q) => ({ p: [...q.pos] as V3, s: [...q.size] as V3, c: q.color, f: kit.pick(flight), part: q.part, k: q.shape, at: q.at }));

/**
 * The bare floor's object, and every era's until its module lands: the plan's nine squares as thin raised tiles the
 * floor draws (floor.ts), and no body. With an era's flight colours it is the generic fallback's.
 */
export function datumVoxels(narrow: boolean, flight: readonly Rgb[], seed = 1): Vox[] {
  return planPieces(createKit(narrow, seed), 0.84, 0.04, 0.02, () => TILE, flight).map((v) => ({ ...v, part: "plan tile" }));
}

/** A piece's angle round the plan (about its back middle), the order bodies fly in. */
const angle = (v: Vox) => Math.atan2(v.p[2] - 0.5, v.p[0]);

/**
 * Pairs two objects over the pool: `[a, b]` per cube, the index of the piece it leaves from in `a` and the one it lands
 * on in `b`. The plan's pieces pair with each other; the bodies are spread over the rest in order of angle, each piece
 * taking a run of cubes in proportion (an object with no body lends its plan's pieces, the orange cell's apart). Every
 * piece of either object has at least one cube.
 */
export function pairUp(a: readonly Vox[], b: readonly Vox[], narrow: boolean): [number, number][] {
  const { plan, body } = POOL[narrow ? "narrow" : "wide"];
  // An object with no body lends its plan's pieces, all but the orange cell's (orange flies only to orange).
  const side = (o: readonly Vox[]) =>
    (o.length > plan
      ? Array.from({ length: o.length - plan }, (_, i) => plan + i)
      : Array.from({ length: plan }, (_, i) => i).filter((i) => Math.floor(o[i].p[0] + 0.5) !== -1 || Math.floor(o[i].p[2] + 0.5) !== 1)
    ).sort((i, j) => angle(o[i]) - angle(o[j]));
  const A = side(a);
  const B = side(b);
  const out: [number, number][] = [];
  for (let i = 0; i < plan; i++) out.push([i, i]);
  for (let j = 0; j < body; j++) out.push([A[Math.floor((j * A.length) / body)], B[Math.floor((j * B.length) / body)]]);
  return out;
}

/** How many cubes leave from (or land on) each piece of an object with `n` pieces. */
export const shares = (pairs: readonly (readonly [number, number])[], end: 0 | 1, n: number) => {
  const out = new Array<number>(n).fill(0);
  for (const pr of pairs) out[pr[end]]++;
  return out;
};

/** Loads one hand-over into `out`: object `a` leaving, object `b` arriving, a cube per pair. Returns the cubes. */
export function fillPair(a: readonly Vox[], b: readonly Vox[], pairs: readonly (readonly [number, number])[], seeds: Float32Array, out: Float32Array): number {
  const ma = shares(pairs, 0, a.length);
  const mb = shares(pairs, 1, b.length);
  pairs.forEach(([i, j], k) => {
    const A = a[i];
    const B = b[j];
    const o = k * STRIDE;
    out.set(A.p, o);
    out.set(A.s, o + 3);
    out.set(B.p, o + 6);
    out.set(B.s, o + 9);
    out.set(A.c, o + 12);
    out.set(A.f, o + 15);
    out.set(B.f, o + 18);
    out.set(B.c, o + 21);
    out.set(seeds.subarray(k * 4, k * 4 + 4), o + 24);
    const [t0, t1] = cubeTimes(A.at ?? [A.p[0], A.p[2]], B.at ?? [B.p[0], B.p[2]]);
    out[o + 28] = t0;
    out[o + 29] = t1;
    out[o + 30] = SHAPES[A.k ?? "box"];
    out[o + 31] = SHAPES[B.k ?? "box"];
    out[o + 32] = ma[i];
    out[o + 33] = mb[j];
  });
  return pairs.length;
}

/** Four seeds per cube, the same for every hand-over. */
export const poolSeeds = (count: number) => Float32Array.from({ length: count * 4 }, createRng(20040611));
