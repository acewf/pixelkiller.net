/**
 * The cube and the era stage share one world (#28): the hero's cube stands over the same 3x3 plan, seen through the same
 * camera, as every era's object. The cube's canvas draws it at rest; as the hero scrolls out, the era stage takes it
 * over and lays it down into the plan's squares (eras/fold.ts). Both canvases read these constants, so the hand-off
 * happens at one scroll position and the two pictures meet there.
 *
 * - **Units.** The cube's world measures in cell pitches (1.08); the era stage's in plan squares (1). A cube point
 *   `(x, y, z)` is the era point `(x / UNIT, (y - FLOOR) / UNIT, z / UNIT)`: the cube's floor is the era stage's.
 * - **Scroll.** `hero progress` is `scrollY / hero height`, as CubeStage reports it. Below `HANDOFF` the cube's canvas
 *   draws the cube; from `HANDOFF` the era stage draws it, and lays it down by `SETTLED` (later on phones: `handoffSpan`).
 * - **Camera.** Over the hero the era stage's base camera stands back (`HERO_ZOOM`), so the whole cube clears the type
 *   as the old hero's did; it comes in to the eras' own framing as the cube is laid down, and stands back again as the
 *   plan folds back into the cube before Roles.
 */

import { NARROW } from "../eras/camera";
import type { QualityLevel } from "../core/types";

/** Cube units per era unit: the cells' pitch, which is the plan's square. */
export const UNIT = 1.08;
/** The cube's floor (cube units, its centre at 0): the cube hovers a little over the plan, its bottom 0.62 squares up. */
export const FLOOR = -2.25;
/** The hero progress at which the era stage takes the cube over (the cube's canvas has let go of its light by then). */
export const HANDOFF = 0.15;
/** The hero progress by which every column of the cube has been laid into its square. */
export const SETTLED = 0.8;
/**
 * Under 720 px the hero's type stands over the cube: the hand-off and the fold wait for it to clear (the strips would
 * part under the headline and the buttons otherwise).
 */
export const HANDOFF_N = 0.35;
export const SETTLED_N = 0.95;
/** The fixed header's height (CSS px): below 900 px the cube is laid down as its slot passes under it. */
export const HEADER_PX = 80;

/**
 * Below 900 px the cube stands in the hero's slot and scrolls away with it, so the fold runs while the slot is on screen:
 * the cube's canvas lets go as the slot's top reaches the header (a tenth of it under), and every column has been laid
 * by the time all but its last 15% has passed under it. `slotTop` is the slot's top in the hero, all in CSS px.
 */
export function slotSpan(slotTop: number, slotH: number, heroH: number): readonly [number, number] {
  const at = (k: number) => Math.min(1, Math.max(0, (slotTop - HEADER_PX + k * slotH) / heroH));
  return [at(0.1), at(0.85)];
}

/** The hero's slot's span, measured once a frame (both canvases ask several times in one); null where it has no box. */
const measured = { at: Number.NaN, span: null as readonly [number, number] | null };
function heroSlotSpan(): readonly [number, number] | null {
  if (typeof document === "undefined") return null;
  const now = frameNow();
  if (now === measured.at) return measured.span;
  measured.at = now;
  const hero = document.getElementById("top");
  const slot = hero?.querySelector<HTMLElement>("[data-slot='hero']");
  const box = slot?.getBoundingClientRect();
  measured.span = hero && box && box.height > 0 ? slotSpan(box.top - hero.getBoundingClientRect().top, box.height, hero.offsetHeight) : null;
  return measured.span;
}

/**
 * `[HANDOFF, SETTLED]` at a viewport `cssWidth`: the one place both canvases read the hand-off's span from. Below 900 px,
 * the hero's slot's (`slotSpan`); without one, the fixed fractions.
 */
export const handoffSpan = (cssWidth: number): readonly [number, number] =>
  (cssWidth < NARROW && heroSlotSpan()) || (cssWidth < 720 ? [HANDOFF_N, SETTLED_N] : [HANDOFF, SETTLED]);
/** The era stage's base camera's zoom while it frames the whole cube (the hero, and the close before Roles). */
export const HERO_ZOOM = 0.7;

/** The hand-overs' easing (s, eras/director `FOLLOW`): the cube and the fold follow the scroll as the eras do. */
const FOLLOW = 0.07;
const eased = { y: 0, at: Number.NaN };

/** The time of the frame being drawn (ms): the same for every canvas's callback in one frame. */
export const frameNow = (): number => {
  const t = document.timeline?.currentTime;
  return typeof t === "number" ? t : performance.now();
};

/**
 * The page's scroll, eased, as both canvases read it: the cube's canvas for its hand-off, the era stage for the fold,
 * its camera and the close before Roles. A wheel's notch then reads as a short scrub, not a step, as a hand-over's does.
 * It is eased once a frame, by whichever canvas draws first (`now`, the frame's time, is the same for both), so the two
 * always agree on the frame the cube changes canvas. The first read, and a gap of more than `jump` px (callers pass a
 * screen, more than a fling's lag: a link to a section, or a page put back at its place), take the scroll as it is.
 */
export function heroScroll(raw: number, now: number, jump: number): number {
  if (Number.isNaN(eased.at) || Math.abs(raw - eased.y) > jump) eased.y = raw;
  else if (now !== eased.at) {
    const dt = Math.min(0.05, Math.max(0, (now - eased.at) / 1000));
    eased.y += (raw - eased.y) * (1 - Math.exp(-dt / FOLLOW));
    if (Math.abs(raw - eased.y) < 0.5) eased.y = raw;
  }
  eased.at = now;
  return eased.y;
}

/** Whether the era stage draws the cube at hero progress `hp` (the cube's canvas has let go of it): the one test both make. */
export const handedAt = (hp: number, cssWidth: number): boolean => hp / handoffSpan(cssWidth)[0] >= 1;

/**
 * Below 900 px both canvases draw at the phone's own resolution, up to 2.5 device px per CSS px, stepping down with the
 * quality ladder; and the era stage multisamples its own buffer at Q2 and Q1 (the slot's scissor bounds the fill).
 * Never under 2: at 1.5 on a 3x phone a scene's edges read as pixels, which a phone's scene must never do.
 */
export const MOBILE_DPR: Record<QualityLevel, number> = { 2: 2.5, 1: 2, 0: 2 };
export const MOBILE_SAMPLES: Record<QualityLevel, number> = { 2: 4, 1: 2, 0: 0 };

/**
 * The cube's canvas's pixel-ratio cap at full quality (renderers/cubeScene): 2, or 2.5 under 900 px. The era stage
 * draws at it while it draws the hero's cube, so the hand-off changes no resolution.
 */
export const heroDpr = (cssWidth: number): number => Math.min(window.devicePixelRatio || 1, cssWidth < NARROW ? MOBILE_DPR[2] : 2);
