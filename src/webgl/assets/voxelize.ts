/**
 * A model's parts as an object's pieces (#35): the matter a hand-over flies, cut from the model's real geometry, so
 * every cube that leaves is a piece of what was standing there.
 *
 * 1. The parts' triangles are sampled densely and the samples mark a grid of voxels of side 1/k, aligned to the floor's
 *    cells (whose lines are at m + 0.5), so no voxel crosses a cell line. The inside is filled (a flood from outside),
 *    and each voxel takes the part and colour of the nearest surface.
 * 2. Voxels merge into boxes, greedily, by part and colour and never across a cell line: the finest grid whose boxes
 *    fit in `count` is used.
 * 3. With `exact`, the largest pieces split (along their longest side, on voxel lines where they can) until there are
 *    exactly `count`: the pool's sizes are fixed (216, or 54 below 900 px).
 *
 * Each piece is clipped to the matter inside it (the surface it holds, and the solid inside), so thin parts give thin
 * pieces at any grid, and takes the colour that covers most of the surface in it (by area, so a small detail drawn in
 * many small triangles does not paint a whole coarse piece). It carries a form read from the surface inside it: curved
 * all round (a blob), curved round y (a disc), gently curved (a round box), sloping down to +x (a wedge), else a slab, a
 * rod or a box by its proportions; a piece larger than `SHAPE_CAP` is never curved (a coarse piece would land as a
 * large disc or column). `inCells` (voxels.ts) makes sure every box lies in one cell.
 */
import type { Rgb } from "@/theme/eras";
import type { EraPiece, V3, Vox, VoxShape } from "../eras/types";
import { inCells } from "../eras/voxels";
import type { GlbPart } from "./glb";

export interface VoxelizeOptions {
  /** How many pieces: at most this many, or exactly this many with `exact`. */
  count: number;
  exact?: boolean;
  /** Which parts to cut (by node name): all by default. */
  parts?: readonly string[];
  /** A gate point for a part the era gates as a whole (a hero, a lever): its pieces carry it as `at`. */
  gate?: (part: string) => readonly [number, number] | undefined;
  /** The finest grid to try, in voxels per floor cell (default 16). */
  maxRes?: number;
}

interface Sample {
  p: V3;
  n: V3;
  part: number;
  colour: number;
  /** The surface area it stands for. */
  w: number;
}

/** A piece's longest side above which it keeps a box's form, never a curved one. */
export const SHAPE_CAP = 0.6;
/** The least a clipped piece measures on any side. */
const LEAST = 0.03;

interface Grid {
  k: number;
  d: number;
  o: V3;
  dim: [number, number, number];
  /** Per voxel: 0 empty, else 1 + the index of its source (a sample-carrying voxel's own key). */
  part: Int16Array;
  colour: Int16Array;
  /** Per voxel, the surface's normal sum, sample count and axis-alignment sum, for the form. */
  nsum: Float32Array;
  count: Uint16Array;
  axis: Float32Array;
  slope: Uint16Array;
  /** Per voxel, which parts have surface in it (or, inside, the nearest surface's). */
  mask: Uint16Array;
  /** Per voxel with surface, the area of each part and colour in it (part * 4096 + colour). */
  votes: Map<number, Map<number, number>>;
  /** Per voxel with surface, the bounds of the surface in it (lo xyz, hi xyz). */
  sb: Float32Array;
  /** Per voxel, whether it is matter: surface, or filled inside. */
  solid: Uint8Array;
}

interface Piece {
  lo: [number, number, number];
  hi: [number, number, number];
  part: number;
  colour: number;
  /** The parts with surface in it. */
  mask: number;
}

interface WorldPiece {
  lo: V3;
  hi: V3;
  part: number;
  colour: number;
  mask: number;
}

/** Samples every triangle about every `step` along each side, at its corners, edges and inside. */
function sample(parts: readonly GlbPart[], step: number, colours: Rgb[]): Sample[] {
  const out: Sample[] = [];
  const key = (c: Rgb) => c.map((x) => x.toFixed(3)).join();
  const index = new Map<string, number>();
  parts.forEach((part, pi) => {
    for (const pr of part.primitives) {
      const k = key(pr.color);
      if (!index.has(k)) {
        index.set(k, colours.length);
        colours.push(pr.color);
      }
      const ci = index.get(k)!;
      const P = pr.positions;
      for (let t = 0; t < pr.indices.length; t += 3) {
        const [a, b, c] = [pr.indices[t] * 3, pr.indices[t + 1] * 3, pr.indices[t + 2] * 3];
        const A: V3 = [P[a], P[a + 1], P[a + 2]];
        const B: V3 = [P[b], P[b + 1], P[b + 2]];
        const C: V3 = [P[c], P[c + 1], P[c + 2]];
        const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
        const e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
        const cr: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const l = Math.hypot(...cr);
        if (l < 1e-12) continue;
        const n: V3 = [cr[0] / l, cr[1] / l, cr[2] / l];
        const len = Math.max(Math.hypot(...e1), Math.hypot(...e2), Math.hypot(C[0] - B[0], C[1] - B[1], C[2] - B[2]));
        const m = Math.max(1, Math.ceil(len / step));
        const w = l / 2 / (((m + 1) * (m + 2)) / 2);
        for (let i = 0; i <= m; i++)
          for (let j = 0; j <= m - i; j++) {
            const u = i / m;
            const v = j / m;
            out.push({ p: [A[0] + e1[0] * u + e2[0] * v, A[1] + e1[1] * u + e2[1] * v, A[2] + e1[2] * u + e2[2] * v], n, part: pi, colour: ci, w });
          }
      }
    }
  });
  return out;
}

/** The samples' bounds. */
function bounds(samples: readonly Sample[]): [V3, V3] {
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const s of samples)
    for (let a = 0; a < 3; a++) {
      lo[a] = Math.min(lo[a], s.p[a]);
      hi[a] = Math.max(hi[a], s.p[a]);
    }
  return [lo, hi];
}

/** Marks, fills and colours a grid of side 1/k, aligned to the floor's cells. */
function rasterise(samples: readonly Sample[], k: number): Grid {
  const d = 1 / k;
  const [lo, hi] = bounds(samples);
  // One voxel of padding all round, so the flood from outside reaches every side.
  const o: V3 = [Math.floor(lo[0] + 0.5) - 0.5 - d, lo[1] - d, Math.floor(lo[2] + 0.5) - 0.5 - d];
  const dim: [number, number, number] = [0, 1, 2].map((a) => Math.floor((hi[a] - o[a]) / d) + 2) as [number, number, number];
  const n = dim[0] * dim[1] * dim[2];
  const votes = new Map<number, Map<number, number>>();
  const sb = new Float32Array(n * 6);
  const g: Grid = { k, d, o, dim, part: new Int16Array(n), colour: new Int16Array(n), nsum: new Float32Array(n * 3), count: new Uint16Array(n), axis: new Float32Array(n), slope: new Uint16Array(n), mask: new Uint16Array(n), votes, sb, solid: new Uint8Array(n) };
  for (const s of samples) {
    const i = Math.min(dim[0] - 1, Math.floor((s.p[0] - o[0]) / d));
    const j = Math.min(dim[1] - 1, Math.floor((s.p[1] - o[1]) / d));
    const l = Math.min(dim[2] - 1, Math.floor((s.p[2] - o[2]) / d));
    const v = i + dim[0] * (j + dim[1] * l);
    const key = s.part * 4096 + s.colour;
    let m = votes.get(v);
    if (!m) {
      m = new Map();
      votes.set(v, m);
      sb.set([s.p[0], s.p[1], s.p[2], s.p[0], s.p[1], s.p[2]], v * 6);
    }
    m.set(key, (m.get(key) ?? 0) + s.w);
    for (let a = 0; a < 3; a++) {
      sb[v * 6 + a] = Math.min(sb[v * 6 + a], s.p[a]);
      sb[v * 6 + 3 + a] = Math.max(sb[v * 6 + 3 + a], s.p[a]);
    }
    g.nsum[v * 3] += s.n[0];
    g.nsum[v * 3 + 1] += s.n[1];
    g.nsum[v * 3 + 2] += s.n[2];
    g.count[v] = Math.min(65535, g.count[v] + 1);
    g.axis[v] += Math.max(Math.abs(s.n[0]), Math.abs(s.n[1]), Math.abs(s.n[2]));
    if (s.n[0] > 0.3 && s.n[1] > 0.3) g.slope[v]++;
    g.mask[v] |= 1 << s.part;
  }
  for (const [v, m] of votes) {
    let best = -1;
    let most = -1;
    for (const [key, c] of m)
      if (c > most) {
        most = c;
        best = key;
      }
    g.part[v] = 1 + Math.floor(best / 4096);
    g.colour[v] = best % 4096;
  }
  // Flood the outside from the padding corner; whatever it does not reach is inside.
  const outside = new Uint8Array(n);
  const stack = [0];
  outside[0] = 1;
  const step = [1, -1, dim[0], -dim[0], dim[0] * dim[1], -dim[0] * dim[1]];
  while (stack.length) {
    const v = stack.pop()!;
    const i = v % dim[0];
    const j = Math.floor(v / dim[0]) % dim[1];
    const l = Math.floor(v / (dim[0] * dim[1]));
    const ok = [i < dim[0] - 1, i > 0, j < dim[1] - 1, j > 0, l < dim[2] - 1, l > 0];
    for (let s = 0; s < 6; s++) {
      const w = v + step[s];
      if (ok[s] && !outside[w] && !g.part[w]) {
        outside[w] = 1;
        stack.push(w);
      }
    }
  }
  // The inside takes the nearest surface's part and colour (a breadth-first spread from the surface).
  let front: number[] = [];
  for (let v = 0; v < n; v++) if (g.part[v]) front.push(v);
  while (front.length) {
    const next: number[] = [];
    for (const v of front) {
      const i = v % dim[0];
      const j = Math.floor(v / dim[0]) % dim[1];
      const l = Math.floor(v / (dim[0] * dim[1]));
      const ok = [i < dim[0] - 1, i > 0, j < dim[1] - 1, j > 0, l < dim[2] - 1, l > 0];
      for (let s = 0; s < 6; s++) {
        const w = v + step[s];
        if (ok[s] && !outside[w] && !g.part[w]) {
          g.part[w] = g.part[v];
          g.colour[w] = g.colour[v];
          g.mask[w] = g.mask[v];
          next.push(w);
        }
      }
    }
    front = next;
  }
  for (let v = 0; v < n; v++) g.solid[v] = g.part[v] ? 1 : 0;
  return g;
}

/**
 * A piece's matter: the box round the surface it holds and the solid inside it (no smaller than `LEAST` a side, and
 * never outside the piece), and the colour covering most of that surface, by area.
 */
function matterOf(g: Grid, p: Piece, lo: V3, hi: V3, fallback: number, step: number, parts: readonly [V3, V3][]): { lo: V3; hi: V3; colour: number } {
  const [X, Y] = g.dim;
  const blo: V3 = [Infinity, Infinity, Infinity];
  const bhi: V3 = [-Infinity, -Infinity, -Infinity];
  const area = new Map<number, number>();
  for (let l = p.lo[2]; l < p.hi[2]; l++)
    for (let j = p.lo[1]; j < p.hi[1]; j++)
      for (let i = p.lo[0]; i < p.hi[0]; i++) {
        const v = i + X * (j + Y * l);
        if (!g.solid[v]) continue;
        const m = g.votes.get(v);
        const ijk = [i, j, l];
        // A voxel's surface reaches a sampling step past its samples (a triangle between two of them), never past the voxel.
        for (let a = 0; a < 3; a++) {
          const v0 = g.o[a] + ijk[a] * g.d;
          blo[a] = Math.min(blo[a], m ? Math.max(v0, g.sb[v * 6 + a] - step) : v0);
          bhi[a] = Math.max(bhi[a], m ? Math.min(v0 + g.d, g.sb[v * 6 + 3 + a] + step) : v0 + g.d);
        }
        if (m) for (const [key, w] of m) area.set(key % 4096, (area.get(key % 4096) ?? 0) + w);
      }
  let colour = fallback;
  let most = -1;
  for (const [c, w] of area)
    if (w > most) {
      most = w;
      colour = c;
    }
  if (!Number.isFinite(blo[0])) return { lo, hi, colour };
  // And never past the bounds of the parts whose surface it holds.
  const plo: V3 = [Infinity, Infinity, Infinity];
  const phi: V3 = [-Infinity, -Infinity, -Infinity];
  parts.forEach(([l, h], pi) => {
    if (!(p.mask & (1 << pi))) return;
    for (let a = 0; a < 3; a++) {
      plo[a] = Math.min(plo[a], l[a]);
      phi[a] = Math.max(phi[a], h[a]);
    }
  });
  for (let a = 0; a < 3; a++) {
    if (plo[a] <= phi[a]) {
      blo[a] = Math.max(blo[a], plo[a]);
      bhi[a] = Math.min(bhi[a], phi[a]);
    }
  }
  const outLo = [...lo] as V3;
  const outHi = [...hi] as V3;
  for (let a = 0; a < 3; a++) {
    // A hair round the surface: a sample on a voxel's face may have been counted in the voxel beside it.
    const l = Math.max(lo[a], blo[a] - 1e-4);
    const h = Math.min(hi[a], bhi[a] + 1e-4);
    if (h <= l) continue;
    const least = Math.min(LEAST, hi[a] - lo[a]);
    const mid = Math.min(Math.max((l + h) / 2, lo[a] + least / 2), hi[a] - least / 2);
    outLo[a] = Math.min(l, mid - least / 2);
    outHi[a] = Math.max(h, mid + least / 2);
  }
  return { lo: outLo, hi: outHi, colour };
}

/** Greedy boxes over the grid, by `key` (part and colour, or part, or nothing), never across a floor cell's line. */
function boxes(g: Grid, key: (v: number) => number): Piece[] {
  const [X, Y, Z] = g.dim;
  const used = new Uint8Array(X * Y * Z);
  const cell = (i: number, a: 0 | 2) => Math.floor(g.o[a] + (i + 0.5) * g.d + 0.5);
  const at = (i: number, j: number, l: number) => i + X * (j + Y * l);
  const out: Piece[] = [];
  for (let l = 0; l < Z; l++)
    for (let j = 0; j < Y; j++)
      for (let i = 0; i < X; i++) {
        const v = at(i, j, l);
        if (!g.part[v] || used[v]) continue;
        const kk = key(v);
        const cx = cell(i, 0);
        const cz = cell(l, 2);
        const free = (a: number, b: number, c: number) => {
          const w = at(a, b, c);
          return !!g.part[w] && !used[w] && key(w) === kk;
        };
        let i1 = i + 1;
        while (i1 < X && cell(i1, 0) === cx && free(i1, j, l)) i1++;
        let l1 = l + 1;
        grow: while (l1 < Z && cell(l1, 2) === cz) {
          for (let a = i; a < i1; a++) if (!free(a, j, l1)) break grow;
          l1++;
        }
        let j1 = j + 1;
        lift: while (j1 < Y) {
          for (let c = l; c < l1; c++) for (let a = i; a < i1; a++) if (!free(a, j1, c)) break lift;
          j1++;
        }
        let mask = 0;
        for (let c = l; c < l1; c++)
          for (let b = j; b < j1; b++)
            for (let a = i; a < i1; a++) {
              used[at(a, b, c)] = 1;
              mask |= g.mask[at(a, b, c)];
            }
        out.push({ lo: [i, j, l], hi: [i1, j1, l1], part: g.part[v] - 1, colour: g.colour[v], mask });
      }
  return out;
}

/** Splits the largest pieces in two, along their longest side, until there are `count`. */
function splitTo(pieces: Piece[], count: number, g: Grid): WorldPiece[] {
  const world = pieces.map((p): WorldPiece => ({ lo: p.lo.map((x, a) => g.o[a] + x * g.d) as V3, hi: p.hi.map((x, a) => g.o[a] + x * g.d) as V3, part: p.part, colour: p.colour, mask: p.mask }));
  const vol = (p: { lo: V3; hi: V3 }) => (p.hi[0] - p.lo[0]) * (p.hi[1] - p.lo[1]) * (p.hi[2] - p.lo[2]);
  while (world.length < count) {
    let at = 0;
    for (let i = 1; i < world.length; i++) if (vol(world[i]) > vol(world[at])) at = i;
    const p = world[at];
    const ext = [0, 1, 2].map((a) => p.hi[a] - p.lo[a]);
    const a = ext.indexOf(Math.max(...ext));
    // On a voxel line nearest the middle where the side spans two voxels or more, else at the middle.
    const steps = Math.round(ext[a] / g.d);
    const cut = steps >= 2 ? p.lo[a] + Math.floor(steps / 2) * g.d : (p.lo[a] + p.hi[a]) / 2;
    const left = { ...p, hi: [...p.hi] as V3 };
    const right = { ...p, lo: [...p.lo] as V3 };
    left.hi[a] = cut;
    right.lo[a] = cut;
    world.splice(at, 1, left, right);
  }
  return world;
}

/** The form a piece takes, from the surface inside it and its proportions. */
function form(g: Grid, p: Piece, size: V3): VoxShape {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  let c = 0;
  let ax = 0;
  let sl = 0;
  const [X, Y] = g.dim;
  for (let l = p.lo[2]; l < p.hi[2]; l++)
    for (let j = p.lo[1]; j < p.hi[1]; j++)
      for (let i = p.lo[0]; i < p.hi[0]; i++) {
        const v = i + X * (j + Y * l);
        nx += g.nsum[v * 3];
        ny += g.nsum[v * 3 + 1];
        nz += g.nsum[v * 3 + 2];
        c += g.count[v];
        ax += g.axis[v];
        sl += g.slope[v];
      }
  const big = Math.max(...size) > SHAPE_CAP;
  if (c >= 6 && !big) {
    const spread = 1 - Math.hypot(nx, ny, nz) / c;
    const aligned = ax / c;
    // A flat face sloping down toward +x over most of it: a wedge.
    if (sl / c > 0.5 && spread < 0.08) return "wedge";
    if (aligned < 0.9 && spread > 0.15) {
      if (spread > 0.45) {
        // Curved round the vertical (a cylinder's wall): a disc; curved every way: a blob.
        let flat = 0;
        for (let l = p.lo[2]; l < p.hi[2]; l++)
          for (let j = p.lo[1]; j < p.hi[1]; j++)
            for (let i = p.lo[0]; i < p.hi[0]; i++) {
              const v = i + X * (j + Y * l);
              if (g.count[v]) flat += Math.abs(g.nsum[v * 3 + 1]) / g.count[v];
            }
        const cells = (p.hi[0] - p.lo[0]) * (p.hi[1] - p.lo[1]) * (p.hi[2] - p.lo[2]);
        return flat / cells < 0.35 ? "disc" : "blob";
      }
      return "round";
    }
  }
  const s = [...size].sort((a, b) => a - b);
  if (s[0] < 0.45 * s[1]) return "slab";
  if (s[1] < 0.45 * s[2]) return "rod";
  return "box";
}

/**
 * A model's parts as pieces: at most `count` (the finest cell-aligned grid whose boxes fit), or exactly `count` with
 * `exact`. Every piece lies in one floor cell, inside its part's bounds; together they cover the parts' surfaces.
 */
export function voxelize(parts: readonly GlbPart[], options: VoxelizeOptions): EraPiece[] {
  const { count, exact = false, maxRes = 16 } = options;
  const chosen = options.parts ? parts.filter((p) => options.parts!.includes(p.name)) : parts;
  if (!chosen.length) throw new Error("voxelize: no parts to cut");
  if (count < 1) throw new Error("voxelize: count must be at least 1");
  const colours: Rgb[] = [];
  const step = 0.5 / maxRes;
  const samples = sample(chosen, step, colours);
  const partBounds = chosen.map((_, i) => bounds(samples.filter((s) => s.part === i)));
  const keys: ((g: Grid) => (v: number) => number)[] = [(g) => (v) => g.part[v] * 4096 + g.colour[v], (g) => (v) => g.part[v], () => () => 0];
  // The finest grid whose boxes fit (a binary search over the resolution); at the coarsest, looser keys (part only,
  // then anything) if they still do not.
  const fit = (k: number, key = keys[0]) => {
    const g = rasterise(samples, k);
    const pieces = boxes(g, key(g));
    return pieces.length <= count ? { g, pieces } : null;
  };
  let best: { g: Grid; pieces: Piece[] } | null = null;
  let [lo, hi] = [1, maxRes];
  while (lo <= hi) {
    const k = (lo + hi) >> 1;
    const f = fit(k);
    if (f) {
      best = f;
      lo = k + 1;
    } else hi = k - 1;
  }
  for (const key of keys.slice(1)) best ??= fit(1, key);
  if (!best) throw new Error(`voxelize: the parts cover more floor cells than ${count} pieces can`);
  const { g, pieces } = best;
  const world = splitTo(pieces, exact ? count : 0, g);
  const out = world.map((w, i): EraPiece => {
    // Clipped to the matter it holds (so thin parts give thin pieces at any grid), in the colour covering most of it.
    const cells = exact ? toGrid(w, g) : pieces[i];
    const { lo: lo3, hi: hi3, colour } = matterOf(g, cells, w.lo, w.hi, w.colour, step, partBounds);
    const size = hi3.map((x, a) => x - lo3[a]) as V3;
    const part = chosen[w.part].name;
    const at = options.gate?.(part);
    return { pos: lo3.map((x, a) => (x + hi3[a]) / 2) as V3, size, color: colours[colour], part, shape: form(g, cells, size), ...(at ? { at } : {}) };
  });
  // Every box in one floor cell (a no-op for these, which never cross a cell line, but the rule is voxels.ts's).
  const asVox = out.map((p): Vox => ({ p: p.pos, s: p.size, c: p.color, f: p.color, part: p.part, k: p.shape, at: p.at }));
  return inCells(asVox).map((v) => ({ pos: v.p, size: v.s, color: v.c, part: v.part!, shape: v.k!, ...(v.at ? { at: v.at } : {}) }));
}

/** A world box back on the grid (the voxels it covers), for reading its surface. */
function toGrid(w: WorldPiece, g: Grid): Piece {
  const lo = w.lo.map((x, a) => Math.max(0, Math.floor((x - g.o[a]) / g.d + 1e-6))) as [number, number, number];
  const hi = w.hi.map((x, a) => Math.min(g.dim[a], Math.max(lo[a] + 1, Math.ceil((x - g.o[a]) / g.d - 1e-6)))) as [number, number, number];
  return { lo, hi, part: w.part, colour: w.colour, mask: w.mask };
}
