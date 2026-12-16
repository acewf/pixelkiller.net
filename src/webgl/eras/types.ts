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

/**
 * The form a piece has at rest, which its cube keeps as it lets go and takes again as it lands (morphing through a cube
 * in the air): a block, a thin slab or a rod (all three boxes), a rounded box, a blob (a round body: a creature, a
 * bulb, a bush), a disc (a coin, a stone, a wheel: a cylinder on the vertical) or a wedge (its top falling to nothing
 * toward +x).
 */
export type VoxShape = "box" | "slab" | "rod" | "round" | "blob" | "disc" | "wedge";

/**
 * One piece of an object at rest: centre, size, colour at rest, and its colour in the air; the part it is cut from and
 * its form (a box by default).
 *
 * A piece is matter: the floor pass draws it while it is at rest and the voxel pass draws its cube while it flies, and
 * the switch happens cell by cell (build.ts). So a piece must lie inside one floor cell (`floor(x + 0.5)`,
 * `floor(z + 0.5)`), which `inCells` (voxels.ts) makes true by cutting a box at the cell lines; or, for a part the era's
 * shader gates as a whole (a hero, a lever), every piece of it names that part's gate point in `at`, and the shader
 * gates the part with `pkPresent(at, ...)`.
 */
export interface Vox {
  p: V3;
  s: V3;
  c: Rgb;
  f: Rgb;
  part?: string;
  k?: VoxShape;
  /** The floor point whose cell lets the piece go and lands it, where the shader gates its whole part there. */
  at?: readonly [number, number];
}

/**
 * A piece as a mesh voxeliser (src/webgl/assets) or an era's own cutter produces it, before the era gives it its flight
 * colour: centre, size, colour at rest (linear 0..1 sRGB triple), the part it is cut from, and its form. `toVox`
 * (voxels.ts) turns a list of them into an object's pieces. The same rule as `Vox` holds: each piece lies in one floor
 * cell (`inCells` cuts boxes there), or names its part's gate point in `at`.
 */
export interface EraPiece {
  pos: V3;
  size: V3;
  color: Rgb;
  part: string;
  shape: VoxShape;
  at?: readonly [number, number];
}

/**
 * An era's object as a mesh (its model's drawn parts, src/webgl/assets `toEraMesh`), drawn by the era stage's mesh pass in the floor's depth buffer with the cubes' lighting
 * (glsl/voxel), and gated cell by cell as the floor is (a fragment is drawn only while its floor cell is at rest), so it
 * loses exactly the pieces whose cubes leave. Triangles, non-indexed: per vertex a position, a normal, a colour and a
 * rigid part (its place in `EraModel.draw`, an index into `meshPose()` and `meshGate()`).
 */
export interface EraMesh {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  /** Per vertex, its rigid part (0..15). Omit for a static mesh. */
  parts?: Uint8Array;
}

/**
 * An era's model (#35): `public/models/eras/<name>.glb` (made by `npm run models`, src/webgl/assets), and
 * `<name>.lo.glb` at the ladder's lower levels. Fetched only on approach (with the era's module), never in the css tier.
 * The director draws the `draw` parts on the mesh pass and cuts the `cut` groups into pieces (src/webgl/assets
 * voxelize: cell-aligned, exactly `count` each, from 900 px up and below), off the frame, before the model is shown.
 */
export interface EraModel {
  name: string;
  draw: readonly string[];
  cut: readonly { parts: readonly string[]; count: readonly [wide: number, narrow: number] }[];
  /**
   * Parts gated as a whole: at a point (a lever, at its pivot: its pieces carry it as `at`), or each piece of it at the
   * floor's nearest grid crossing (bulbs standing on the cell lines). Others are gated cell by cell, as the floor is.
   */
  gates?: Readonly<Record<string, readonly [number, number] | "crossing">>;
  /** Parts that glow (bulbs, torches, pads): unlit, in the model's own colour, 0..1 of it, scaled by `meshPulse()`. */
  glow?: Readonly<Record<string, number>>;
}

/**
 * An object as the hand-over sees it (the interface an era module describes its object with; #33's eras use it as is):
 *
 * - The first pieces are the plan's, exactly `POOL.plan` of them (81, or 36 below 900 px: each of the nine squares cut
 *   n x n, `planPieces` in voxels.ts, in its order), and they must be real matter the era draws (bosses, keys, plates,
 *   tiles): the plan's pieces fly to the plan's pieces.
 * - The rest is the body, up to `POOL.body` pieces (216, or 54), each a visible piece of a part, cut from the era's
 *   own geometry. No piece is parked or of size zero: nothing grows out of, or shrinks into, nothing.
 *
 * The two objects of a hand-over may have different counts. `pairUp` (voxels.ts) spreads the pool's cubes over both: a
 * piece that more than one cube leaves splits into them in the air, and a piece that more than one cube lands on is
 * made by them merging; an object with no body lends its plan's pieces to the other's body (they split from, or
 * merge into, the plan's real tiles).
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
  /**
   * The page's scroll position (CSS px), as the director has it for this frame. Read it here, not from `window`: a read
   * of the page in the frame, after a write, makes the browser restyle it before it can draw.
   */
  y: number;
  /**
   * Below 900 px, where the screen's top stands in the canvas (CSS px): the canvas is part of the page there, a little
   * taller than the screen, so a screen position is this much lower in the view. 0 elsewhere.
   */
  top: number;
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
  /**
   * Below 900 px, whether its hand-over in lands as its slot comes wholly on screen (its build's rise bent to it,
   * build.ts `landRise`): an era whose toy, right under the slot, must never be pressed while its pieces are in the air.
   */
  landsInSlot?: boolean;
  glsl: EraGlsl;
  /** The uniforms its `head` declares, read with `uniformLocations`. */
  uniforms: readonly string[];
  /** Steps the era's state. Returns true while something moves without a scroll (keeps the loop running). */
  update(frame: EraFrame): boolean;
  /** Sets its uniforms on the bound program. */
  upload(gl: WebGL2RenderingContext, at: Record<string, WebGLUniformLocation | null>): void;
  /**
   * Its object as voxels (`narrow`: the coarser cut below 900 px). With a model, `cut` holds its pieces once it has
   * loaded and been cut, a list per `model.cut` group, in order; until then the object is drawn and flown without it.
   */
  voxels(narrow: boolean, cut?: readonly EraPiece[][]): EraVoxels;
  /** Its model, if it has one: the director fetches it with the module, draws it and cuts its pieces. */
  model?: EraModel;
  /** Each drawn part's transform this frame, 16 floats a part in `model.draw`'s order (column-major); null: rest. */
  meshPose?(): Float32Array | null;
  /**
   * Each drawn part's own presence, two floats a part (the most its `vin` may be, the least its `vout` may be), where a
   * part comes and goes on the era's own clock (Leo Burnett's products in the morph); null: the era's presence.
   */
  meshGate?(): Float32Array | null;
  /** The glowing parts' strength this frame (a chase, a win's flash), 1 by default; see `EraModel.glow`. */
  meshPulse?(): number;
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
   * from one product to the other, on the same program): counted as the hand-over's cubes, not a burst. With `chips`,
   * they are the swarf a tool throws as it cuts (Undrd): counted apart from the reward burst. Each cube's form is the
   * float at 30 (`VoxShape` as `SHAPES` numbers it). `cut` is its model's pieces for this frame's cut, as `voxels`
   * gets them, once the model is drawn (a burst made of the model's own pieces flies them, never nothing).
   */
  burst?(cut?: readonly EraPiece[][]): { data: Float32Array; count: number; h?: number; chips?: boolean };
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
