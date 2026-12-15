/**
 * The era stage's maths, all pure functions of scroll, so everything scrubs and reverses (spec #28, 3.2).
 *
 * - An era's **build** `w` (0..1) rises over about a screen as its section arrives, holds through it, and falls
 *   over the next screen. Its stages: seep (`w` 0 to 0.5), the hand-over, alive (`w` 0.72 to 1).
 * - The **hand-over** `h` (0..1) between two neighbours runs from where the upper era's build falls to 0.72 to
 *   where the lower one's rises to 0.72. Either neighbour may be the bare floor (null).
 * - An object leaves and lands **one floor cell at a time**, in a wave from the orange cell. The floor pass draws
 *   a cell only while it is at rest (`present`, and its GLSL twin `pkPresent`); the voxel pass draws its cubes only
 *   while they fly (`cubeTimes`). Both come from the constants here, so they cannot drift.
 *
 * `c` is the document y of the viewport's centre (`scrollY + vh / 2`); `vh` is the viewport's height.
 */

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** 0 at `a`, 1 at `b`, linear between. */
export const lin = (a: number, b: number, x: number) => clamp01((x - a) / (b - a));
/** `lin` eased with smoothstep, as GLSL's `smoothstep(a, b, x)`. */
export const ss = (a: number, b: number, x: number) => {
  const t = lin(a, b, x);
  return t * t * (3 - 2 * t);
};

/** How early (in viewports) an era's build starts to rise before its section's top reaches the centre. */
export const LEAD = 0.55;
/** How long (in viewports) an era's build takes to fall after its section's bottom passes the centre. */
export const TAIL = 0.68;
/** The build is full this far (viewports) past the section's top, and starts to fall this far before its bottom. */
const RISE_END = 0.45;
const FALL_START = 0.12;
/** The build at which an object has landed, and from which it leaves. */
export const ALIVE = 0.72;

/**
 * A section's document extent, and its own lead and tail where it bends them (0.4 to 0.95), and its rise's end where it
 * bends that (`RISE_END` otherwise).
 */
export interface Extent {
  top: number;
  bot: number;
  lead?: number;
  tail?: number;
  rise?: number;
}

/** An era's build at centre `c`. */
export function wAt(e: Extent, c: number, vh: number): number {
  const lead = e.lead ?? LEAD;
  const tail = e.tail ?? TAIL;
  return Math.min(lin(e.top - lead * vh, e.top + (e.rise ?? RISE_END) * vh, c), 1 - lin(e.bot - FALL_START * vh, e.bot + tail * vh, c));
}

/** A build's stages: seep (0 to 0.5), the old assemble (0.42 to 0.82, kept for type accents), alive (0.72 to 1). */
export const stages = (w: number): [seep: number, assemble: number, alive: number] => [ss(0, 0.5, w), ss(0.42, 0.82, w), ss(ALIVE, 1, w)];

/** Where era `e`'s build reaches `x` on the way up, as a centre position. */
export const rise = (e: Extent, x: number, vh: number) => e.top - (e.lead ?? LEAD) * vh + x * ((e.lead ?? LEAD) + (e.rise ?? RISE_END)) * vh;
/** Where era `e`'s build falls to `x` on the way down. */
export const fall = (e: Extent, x: number, vh: number) => e.bot - FALL_START * vh + (1 - x) * ((e.tail ?? TAIL) + FALL_START) * vh;

/**
 * The rise's end (viewports past the section's top) that lands era `e`'s hand-over in, its build at `ALIVE`, with the
 * centre `at` px past its top (`at`: where a slot of the section is wholly on screen). Only ever sooner than
 * `RISE_END`, and never before the top.
 */
export function landRise(e: Extent, at: number, vh: number): number {
  const lead = e.lead ?? LEAD;
  return Math.min(RISE_END, Math.max(0, (lead + at / vh) / ALIVE - lead));
}

/** The bare floor's side of a hand-over starts (or ends) this deep in the neighbour's build: a shorter run. */
export const FLOOR_RISE = 0.22;
export const FLOOR_FALL = 0.2;

/** The centre positions where the hand-over from `upper` to `lower` starts and ends (null: the bare floor). */
export function hSpan(upper: Extent | null, lower: Extent | null, vh: number): [number, number] {
  if (!upper && !lower) return [Infinity, Infinity];
  const start = !upper ? rise(lower!, FLOOR_RISE, vh) : fall(upper, ALIVE, vh);
  const end = !lower ? fall(upper!, FLOOR_FALL, vh) : rise(lower, ALIVE, vh);
  return [start, end];
}

/** The hand-over's progress at centre `c`. */
export const hAt = (span: readonly [number, number], c: number) => lin(span[0], span[1], c);

/* ------------------------------------------------------------------ cells */

/** The orange cell, in plan coordinates (x, z): the wave leaves from it and lands back on it. */
export const ORANGE_CELL = [-1, 1] as const;
/** A cell this far (cells) from the orange one is the last to go. */
export const DELAY_RANGE = 5.5;
/** The share of a hand-over over which the cells let go (and, at its end, land). */
export const STAGGER = 0.28;

/** A floor cell's delay, 0 at the orange cell to 1 at the far edge: `floor(p + 0.5)` names the cell. */
export function cellDelay(x: number, z: number): number {
  return Math.min(Math.hypot(Math.floor(x + 0.5) - ORANGE_CELL[0], Math.floor(z + 0.5) - ORANGE_CELL[1]) / DELAY_RANGE, 1);
}

/** The `h` at which a cell of the leaving object lets go. */
export const letGoAt = (d: number) => d * STAGGER;
/** The `h` at which a cell of the arriving object has landed. */
export const landAt = (d: number) => 1 - (1 - d) * STAGGER;

/**
 * Whether the floor pass draws an object's cell at (x, z): its arrival `vin` has reached the cell's landing, and
 * its departure `vout` has not passed the cell's let-go. A whole object at rest is `vin = 1, vout = 0`.
 */
export function present(x: number, z: number, vin: number, vout: number): 0 | 1 {
  const d = cellDelay(x, z);
  return vin >= landAt(d) && letGoAt(d) >= vout ? 1 : 0;
}

/** A cube's two times: when its cell lets go of the leaving object `a`, and when its cell in the arriving `b` has landed. */
export const cubeTimes = (a: readonly [number, number], b: readonly [number, number]): [number, number] => [
  letGoAt(cellDelay(a[0], a[1])),
  landAt(cellDelay(b[0], b[1])),
];

/** The voxel pass draws a cube only between its two times (the floor pass draws it at either end). */
export const inFlight = (h: number, t: readonly [number, number]) => h > t[0] && h < t[1];

const glslFloat = (n: number) => (Number.isInteger(n) ? `${n}.0` : String(n));

/**
 * The GLSL twin of `cellDelay` and `present`: `pkDelay(p)` and `pkPresent(p, vin, vout)` for a floor point
 * `p = (x, z)`. GLSL's `step(edge, x)` is `x >= edge`, as `present` reads.
 */
export const PRESENCE_GLSL = /* glsl */ `
const float PK_STAGGER = ${glslFloat(STAGGER)};
float pkDelay(vec2 p){ return min(length(floor(p + 0.5) - vec2(${glslFloat(ORANGE_CELL[0])}, ${glslFloat(ORANGE_CELL[1])})) / ${glslFloat(DELAY_RANGE)}, 1.0); }
float pkPresent(vec2 p, float vin, float vout){ float d = pkDelay(p); return step(1.0 - (1.0 - d) * PK_STAGGER, vin) * step(vout, d * PK_STAGGER); }
`;
