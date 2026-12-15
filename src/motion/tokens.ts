/**
 * Motion tokens. The single JavaScript source for durations and easings; the
 * CSS twin is the `--pk-ease-*`, `--pk-dur-*` and `--pk-stagger*` block in
 * src/app/globals.css, and tokens.test.ts fails if the two drift apart.
 */

export type Bezier = readonly [number, number, number, number];

export const ease = {
  /** Entrances, reveals, settles. */
  out: [0.16, 1, 0.3, 1],
  /** Exits. */
  in: [0.7, 0, 0.84, 0],
  /** Camera moves, things that travel. */
  inout: [0.76, 0, 0.24, 1],
  /** Small overshoot: arrows, cell pop, cursor ticks. */
  snap: [0.3, 1.4, 0.4, 1],
} as const satisfies Record<string, Bezier>;

/** Milliseconds, indexed by the token number (`dur[3]` is `--pk-dur-3`). */
export const dur = {
  1: 90,
  2: 180,
  3: 320,
  4: 560,
  5: 900,
  6: 1400,
} as const;

/** Per-item delay for rows, lines and cells; headline lines use `staggerLine`. */
export const stagger = 45;
export const staggerLine = 90;

/** One beat at 124 BPM (60 000 / 124, rounded): the Pkage era's type steps on it. `--pk-beat` in CSS. */
export const beat = 484;

/**
 * The intro's schedule, in milliseconds. `min` and `cap` bound the loader (the cells
 * fill no faster than `min`, and the intro gives up waiting at `cap`); the rest are
 * offsets from L, the moment loading finished.
 */
export const intro = {
  min: 600,
  cap: 2500,
  /** The three layers start to settle. */
  settle: 200,
  /** Stagger between the layers' settles. */
  settleStagger: 120,
  /** The floor grid wipes out; reflection and dust fade in. */
  floor: 500,
  /** The accent cell ignites. */
  ignite: 1200,
  /** Cell hover and press are enabled. */
  hover: 1400,
} as const;

/** The CSS `cubic-bezier()` string for a token, for the Web Animations API and inline styles. */
export const cssEase = (name: keyof typeof ease): string => `cubic-bezier(${ease[name].join(", ")})`;

/** Solves a cubic-bezier easing at progress `x` in [0, 1]. Matches the CSS timing function. */
export function bezier([x1, y1, x2, y2]: Bezier, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const axis = (a: number, b: number, t: number) => 3 * a * (1 - t) ** 2 * t + 3 * b * (1 - t) * t ** 2 + t ** 3;
  const slope = (a: number, b: number, t: number) =>
    3 * a * (1 - t) ** 2 + 6 * (b - a) * (1 - t) * t + 3 * (1 - b) * t ** 2;
  let t = x;
  for (let i = 0; i < 8; i++) {
    const error = axis(x1, x2, t) - x;
    const d = slope(x1, x2, t);
    if (Math.abs(error) < 1e-6 || d === 0) break;
    t -= error / d;
  }
  return axis(y1, y2, Math.min(1, Math.max(0, t)));
}

const GLYPHS = "01234567ABCDEFXYZ#/+-<>";

/**
 * The text a scramble shows at `progress` (0 to 1): characters settle left to
 * right, the rest show random glyphs. Spaces and punctuation never scramble,
 * so the width stays put. Pure for a given `random`.
 */
export function scrambleAt(target: string, progress: number, random: () => number = Math.random): string {
  const settled = Math.floor(Math.min(1, Math.max(0, progress)) * target.length);
  let out = "";
  for (let i = 0; i < target.length; i++) {
    const ch = target[i];
    out += i < settled || !/[A-Za-z0-9]/.test(ch) ? ch : GLYPHS[Math.floor(random() * GLYPHS.length)];
  }
  return out;
}

/**
 * Scrambles `target` into place over `duration` ms (`dur[3]` by default) and
 * calls `onFrame` with each string, the last one being `target` itself. Returns
 * a cancel function. With reduced motion, or in an environment without
 * animation frames, it writes `target` at once.
 */
export function scramble(
  target: string,
  onFrame: (text: string) => void,
  { duration = dur[3], random = Math.random }: { duration?: number; random?: () => number } = {},
): () => void {
  const instant =
    typeof requestAnimationFrame !== "function" ||
    (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  if (instant) {
    onFrame(target);
    return () => {};
  }
  let frame = 0;
  const start = performance.now();
  const tick = (now: number) => {
    const progress = Math.min(1, (now - start) / duration);
    onFrame(progress >= 1 ? target : scrambleAt(target, progress, random));
    if (progress < 1) frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}

/** Reduced motion on the era stage: the still frames of two eras cross-fade over this long when the era under the centre changes. */
export const eraCrossfade = 450;

/** The grain layer steps at 12 fps through eight frames (`--pk-grain-cycle`). */
export const grainCycle = 667;

/**
 * The kill transition, in milliseconds. The first kill of a session runs long, so the
 * effect is seen once; later ones are quicker. Input returns at the end of the total.
 */
export const kill = {
  first: 1500,
  later: 1100,
  /** Share of the total the curtain takes to close; the rest is the new page assembling. */
  coverShare: 0.4,
  /**
   * With a driver that overlaps the halves (the html-in-canvas tier): the shatter runs until this share of the total
   * (1,100 of 1,500 ms, spec 11 choreography 3), starting at the lead, and the new page assembles from `assembleAt`
   * (500 ms) to the total, over it.
   */
  shatterEnd: 11 / 15,
  assembleAt: 1 / 3,
  /** Reduced motion with the html-in-canvas tier: a per-cell dither swap. Other tiers cut. */
  dither: 400,
  /** The curtain takes at least this long to fall away, however long the route swap ate of the total. */
  openFloor: dur[3],
  /** A route that has not painted by now is slow: the curtain stays closed but the page is released (not inert). */
  settleCap: 1200,
  /**
   * A navigation asked for while the curtain's stage is mounting (a tap's pointerdown started it) waits this long for it:
   * the transition if the stage is up in time, a cut at the cap otherwise (transition.ts).
   */
  curtainWait: 300,
  /** Past this the route is given up on and the browser navigates to it as a document. */
  hardCap: 8000,
  /** A pointer press this recent is the click that started a navigation (where the effect spreads from). */
  clickWindow: 800,
  /** The css tier's wipe leaves in this share of the time it took to arrive (exits take about 60%). */
  wipeExit: 0.6,
} as const;
