/**
 * The hand-over's matter, counted (#35): at a hand-over's `h`, how many pieces of the leaving object are still at rest,
 * how many cubes fly, how many pieces of the arriving object have landed, and the splits and merges so far. Nothing is
 * created or destroyed, so `restA + flying + restB - splits + merges` is the leaving object's piece count at every `h`.
 *
 * A pure reading of the pairing (`pairUp`) and the presence rule (build.ts): the unit tests and the test hook use it;
 * the director does not import it. The hero's fold (fold.ts: the cube's cells laid into the plan's pieces, and folded
 * back before Roles) is counted the same way, its cells the leaving object (`foldMatterAt`).
 */
import { cubeTimes, landAt, letGoAt, cellDelay } from "./build";
import { foldPieces } from "./fold";
import type { Vox } from "./types";

export interface Matter {
  restA: number;
  flying: number;
  restB: number;
  /** Extra cubes a piece split into, over the pieces that have let go. */
  splits: number;
  /** Extra cubes that merged into a piece, over the pieces that have landed. */
  merges: number;
}

const gate = (v: Vox) => v.at ?? ([v.p[0], v.p[2]] as const);

export function matterAt(a: readonly Vox[], b: readonly Vox[], pairs: readonly (readonly [number, number])[], h: number): Matter {
  const ma = new Array<number>(a.length).fill(0);
  const mb = new Array<number>(b.length).fill(0);
  let flying = 0;
  for (const [i, j] of pairs) {
    ma[i]++;
    mb[j]++;
    const [t0, t1] = cubeTimes(gate(a[i]), gate(b[j]));
    if (h > t0 && h < t1) flying++;
  }
  const m: Matter = { restA: 0, flying, restB: 0, splits: 0, merges: 0 };
  a.forEach((v, i) => {
    const [x, z] = gate(v);
    if (h <= letGoAt(cellDelay(x, z))) m.restA++;
    else m.splits += ma[i] - 1;
  });
  b.forEach((v, j) => {
    const [x, z] = gate(v);
    if (h >= landAt(cellDelay(x, z))) {
      m.restB++;
      m.merges += mb[j] - 1;
    }
  });
  return m;
}

/** The floor cell a piece is gated by, and whether the whole piece lies in it (or is gated as a part, by `at`). */
export function inOneCell(v: Vox): boolean {
  if (v.at) return true;
  const cell = (x: number) => Math.floor(x + 0.5);
  const e = 1e-4;
  return [0, 2].every((k) => cell(v.p[k] - v.s[k] / 2 + e) === cell(v.p[k] + v.s[k] / 2 - e));
}

/** The fold's matter at `h` (the close runs it backwards: `h = 1 - close`), with `killed` cells drawn dead. */
export function foldMatterAt(narrow: boolean, killed: ReadonlySet<number>, h: number): Matter {
  const { a, b, pairs } = foldPieces(narrow, killed);
  return matterAt(a, b, pairs, h);
}
