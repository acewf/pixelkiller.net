/**
 * What the transition controller and the cube scene share about a kill, with no WebGL in it (the
 * controller ships in every tier): the `pk:kill` event, and the clock of a Back that the home scene
 * reads when it mounts again. The choreography itself is webgl/scene/killFx.ts.
 */
import { kill as killTokens } from "./tokens";

/** Dispatched on `window` at t = 0 of a fresh kill. The sound hook (#26) and the scene listen to it. */
export const KILL_EVENT = "pk:kill";

export interface KillDetail {
  /** The killed cell, `y * 9 + z * 3 + x`. */
  cell: number;
  slug: string | null;
  /** Which way the navigation plays; only `curtain` has the environment's response. */
  mode: "curtain" | "dither" | "wipe" | "cut";
  /** The transition's total (ms), or 0 when none plays. Everything in the response scales with it. */
  total: number;
  /** Milliseconds the page waits (still live) before it starts to shatter, so the response reads first. */
  lead: number;
}

/** The share of the first kill's total the page waits before it shatters (180 of 1,500: the spec's shatter start). */
export const LEAD_SHARE = 180 / killTokens.first;

/** The lead for a transition of `total` ms. */
export const leadFor = (total: number): number => Math.round(total * LEAD_SHARE);

export function announceKill(detail: KillDetail): void {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent<KillDetail>(KILL_EVENT, { detail }));
}

/** The scene's light is down and its camera pushed in: the environment still shows the last kill. */
let dipped = false;
export const environmentDipped = () => dipped;
export const setEnvironmentDipped = (value: boolean) => {
  dipped = value;
};

/** A Back that is playing: when it started (performance.now) and its total. The home scene mounts later and joins it. */
let back: { at: number; total: number } | null = null;
export const startBack = (total: number, at = performance.now()) => {
  back = { at, total };
};
export const backClock = () => back;
export const clearBack = () => {
  back = null;
};
