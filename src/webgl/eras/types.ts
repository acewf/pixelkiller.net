/**
 * What an era module is (spec #28, 5.3). The director owns the floor, the camera, the hand-over and the
 * pool; an era adds three pieces of GLSL to the floor, a description of its object as voxels, its own state
 * (driven by scroll, time and its toy) and, optionally, what stands on the floor (SVG props). An era with no
 * module yet is drawn by the generic fallback (registry.ts). Adding an era is one file and one registry line.
 */
import type { ChapterId } from "@/content/career";
import type { Rgb } from "@/theme/eras";
import type { Camera, Pose, View } from "./camera";

export type V3 = [number, number, number];

/** The rough form a piece is cut from: a block, a thin slab, a rod (a leg, a beam), or a piece of a rounded body. */
export type VoxShape = "box" | "slab" | "rod" | "round";

/**
 * One cube of an object at rest: centre, size, colour at rest, and its colour in the air. Where an era describes its
 * object from its real geometry, each piece also names the part it is cut from and that part's rough form, so a
 * hand-over can emit it from that part and morph it from that form.
 */
export interface Vox {
  p: V3;
  s: V3;
  c: Rgb;
  f: Rgb;
  part?: string;
  k?: VoxShape;
}

/**
 * An object as the pool sees it: exactly the pool's length. The plan's pieces come first, in the same order in
 * every object (9 squares x 3 x 3, or 2 x 2 below 900 px); the body fills the rest, and cubes it does not need are
 * parked at size zero somewhere that makes sense for it.
 */
export interface EraVoxels {
  /** The object as it lands (the hand-over into the era). */
  inn: Vox[];
  /** The object as it leaves, when it has changed on the way (Undrd's stock is milled): defaults to `inn`. */
  out?: Vox[];
}

/**
 * The era's GLSL, spliced into the floor shader (floor.ts). Each statement block reads the floor's locals:
 * `fc` (the fragment), `p` (floor point x, z), `q` (grid coordinates), `r2`, `r`, `box` (max(|x|, |z|)), `lineX`,
 * `lineZ`, `thin`, `px`, `rf` (the ray, aimed at the floor), `vd` (its distance), `above` (the sky), `sv` (the plan's
 * anchor on screen), `textSide`, `under`, `deco` and `hush` (text safety), `flr` (on the floor, not the sky), the
 * ground (`ground`, `ink`, `lite` from 0 on the dark ground to 1 on a light era's, `dark = 1 - lite`), and `seep`,
 * `alive`, `rest` (this era's stages: seep light, alive, and how much of its object is at rest), with `uVin` and `uVout`
 * for `pkPresent`. The full program's `object` and `alive` also read the plan's `ci`, `f`, `isAcc` and `occ`. They
 * change `col`: light adds to it, and line work and shapes are painted with `pkPaint(colour, amount)`, which covers
 * what is under it in the seep-only program too. `object` may set `zHit` (view depth) for the cubes.
 */
export interface EraGlsl {
  /** Uniforms and functions, at the top level. */
  head: string;
  /** Light and line work. Also compiled alone into the era's seep-only program, where `col` starts at nothing. */
  seep: string;
  /** The object at rest, gated cell by cell by `pkPresent(p, uVin, uVout)`. */
  object: string;
  /** The running object: what moves once built. */
  alive: string;
  /** The grid's coordinates for a floor point `p` (a GLSL vec2 expression), where the era bends the ruled lines. */
  grid?: string;
  /** How much of the base plan the object takes over at `p` (a GLSL float), where it draws the squares itself. */
  take?: string;
  /** How much of the orange cell's glow stays (a GLSL float), where the object lights the cell its own way. */
  accGlow?: string;
}

/** What an era's `update` and `place` see each frame. */
export interface EraFrame {
  /** Build, 0..1. */
  w: number;
  /** Seep (0 to 0.5), the old assemble (0.42 to 0.82), alive (0.72 to 1), eased. */
  stages: readonly [number, number, number];
  /** How far the viewport's centre is through the section, 0..1. */
  progress: number;
  /** Scene seconds (stepped, clamped), 0 while still. */
  time: number;
  /** Scene seconds since the last frame (clamped). */
  dt: number;
  /** Wall-clock seconds since the last frame: toy timers run on it. */
  real: number;
  /** Reduced motion: one still frame, fully built. */
  still: boolean;
  /** Quality ladder: 2 everything, 1 no sparks and half the dust, 0 stills redrawn only on scroll. */
  quality: 0 | 1 | 2;
  /** The pointer on the floor (x, z) and its strength, 0 without one. */
  pointer: readonly [number, number, number];
  /** The pointer on screen (CSS px), x -1 without one. */
  cursor: readonly [number, number];
  /** Below 900 px. */
  narrow: boolean;
}

/** What stands on the floor, as DOM in the props layer, placed from the era's own camera. */
export interface EraProps {
  /** `alpha` is 0 while a hand-over touching the era is in flight. `clear(y)` is how clear of text a screen y is (phones). */
  place(cam: Camera, view: View, frame: EraFrame, alpha: number, clear: (y: number) => number): void;
  hide(): void;
  dispose(): void;
}

export interface EraModule {
  id: ChapterId;
  pose: Pose;
  /** The pose below 900 px, where it differs. */
  poseMobile?: Pose;
  /** Its own lead and tail (0.4 to 0.95), where it bends the build. */
  lead?: number;
  tail?: number;
  glsl: EraGlsl;
  /** The uniforms its `head` declares, read with `uniformLocations`. */
  uniforms: readonly string[];
  /** Steps the era's state. Returns true while something moves without a scroll (keeps the loop running). */
  update(frame: EraFrame): boolean;
  /** Sets its uniforms on the bound program. */
  upload(gl: WebGL2RenderingContext, at: Record<string, WebGLUniformLocation | null>): void;
  /** Its object as voxels (`narrow`: the coarser cut below 900 px). */
  voxels(narrow: boolean): EraVoxels;
  /**
   * Which of its objects is on the table, where it has more than one (Leo Burnett's trainer or car): the hand-over
   * loads its cubes again when this changes. Changes only while no hand-over touching the era is in flight.
   */
  readonly variant?: string;
  /** Builds its props in the layer, if it has any. */
  props?(layer: HTMLElement): EraProps;
  /** A press of its toy (`pk:era-toy`): the stage's half of the result. */
  toy?(action: string): void;
  /**
   * Cubes it throws of its own (the Gamesys win, the page's one reward burst): `count` cubes in `data`, each laid out
   * as the pool's (place at 0, size at 3, colour at 12, seed at 24), stepped in `update`. Drawn on their own buffer.
   * With `h`, they are a pair as `fillPair` lays it out and fly as a hand-over does at that `h` (Leo Burnett's morph
   * from one product to the other, on the same program): counted as the hand-over's cubes, not a burst.
   */
  burst?(): { data: Float32Array; count: number; h?: number };
  /** Its state for the test hook (`window.__pkEra.state(id)`, with `?perf`). */
  debug?(): unknown;
}

/** An era module's file: a factory, so each mount starts from a fresh state. */
export type EraFactory = () => EraModule;

/** The colours an era's cubes take: its flight palette and the light they throw on the floor. */
export interface EraColours {
  glow: Rgb;
  flight: readonly Rgb[];
}
