/**
 * The intro's schedule, from L (the moment loading finished). Pure: the scene
 * asks for the frame at `s` seconds after L, or null while still loading.
 *
 * While loading the camera looks straight down, so the cube reads as a 3x3
 * plan and the cells fill in. At L the camera tilts to its rest pose over
 * `dur-6`, the layers settle, the floor wipes outward, the reflection and dust
 * fade in, the accent ignites and, a little later, hover switches on.
 */
import { bezier, dur, ease, intro } from "../../motion/tokens";
import type { IntroPhase } from "../core/types";

/** Extra gap between the three layers at the start of the settle (world units). */
export const LAYER_GAP = 1.5;
/** The floor's wipe ends this far from the footprint (world units): past the visible grid. */
export const WIPE_RADIUS = 80;

export interface IntroFrame {
  phase: IntroPhase;
  /** 0 looking straight down (the plan), 1 at the rest pose. */
  tilt: number;
  /** Scene light, 0..1. */
  light: number;
  /** Settle progress of each layer (0 apart, 1 together), by layer index. */
  settle: readonly [number, number, number];
  /** Radius of the floor reveal, world units from the footprint. */
  wipe: number;
  /** Reflection and dust opacity. */
  fade: number;
  /** Accent glow, 0..1. */
  ignite: number;
  /** A 90 ms flash as the accent ignites, 1 to 0. */
  flash: number;
  /** Cells can be hovered and pressed. */
  hover: boolean;
}

const progress = (ms: number, length: number) => Math.min(1, Math.max(0, ms / length));
const ms = (s: number) => s * 1000;

/** When the whole intro has finished, in ms after L. */
export const INTRO_END = Math.max(
  dur[6],
  intro.settle + 2 * intro.settleStagger + dur[5],
  intro.floor + dur[5],
  intro.ignite + dur[4],
  intro.hover,
);

const LOADING: IntroFrame = {
  phase: "load",
  tilt: 0,
  light: 0,
  settle: [0, 0, 0],
  wipe: 0,
  fade: 0,
  ignite: 0,
  flash: 0,
  hover: false,
};

const DONE: IntroFrame = {
  phase: "done",
  tilt: 1,
  light: 1,
  settle: [1, 1, 1],
  wipe: WIPE_RADIUS,
  fade: 1,
  ignite: 1,
  flash: 0,
  hover: true,
};

/** The frame `s` seconds after L; null while loading, Infinity for the finished scene. */
export function introAt(s: number | null): IntroFrame {
  if (s === null) return LOADING;
  const t = ms(s);
  if (t >= INTRO_END) return DONE;
  const settle = (layer: number) =>
    bezier(ease.out, progress(t - intro.settle - layer * intro.settleStagger, dur[5]));
  const fire = t - intro.ignite;
  return {
    phase: "play",
    tilt: bezier(ease.inout, progress(t, dur[6])),
    light: bezier(ease.inout, progress(t, dur[6])),
    settle: [settle(0), settle(1), settle(2)],
    wipe: bezier(ease.out, progress(t - intro.floor, dur[5])) * WIPE_RADIUS,
    fade: bezier(ease.out, progress(t - intro.floor, dur[5])),
    ignite: bezier(ease.out, progress(fire, dur[4])),
    flash: fire > 0 ? 1 - progress(fire, dur[1]) : 0,
    hover: t >= intro.hover,
  };
}

/**
 * The order the cells fill in: column by column (so the plan's squares appear one at a
 * time from the top), the top layer of each column first. Cell index = y * 9 + z * 3 + x.
 * `last` (the orange cell) is held back to land last, on the beat the headline rises to (#28).
 */
export function fillOrder(last?: number): number[] {
  const order: number[] = [];
  for (let column = 0; column < 9; column++) for (let y = 2; y >= 0; y--) if (y * 9 + column !== last) order.push(y * 9 + column);
  if (last !== undefined) order.push(last);
  return order;
}
