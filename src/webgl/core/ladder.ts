/**
 * The quality ladder's decision: when to step down a level. Pure, so it can be
 * tested with synthetic samples.
 *
 * Frame cadence alone is a bad signal: a 30 Hz-capped device (Energy Saver, Low
 * Power) draws a cheap scene every 33 ms, and a 10 fps device that stalls has
 * gaps no window can average. So the decision rests on what a frame costs
 * (main-thread draw time plus GPU time where the timer query exists), and falls
 * back to the interval between frames only when that interval is not steady,
 * which is what a slow device looks like.
 *
 * Steady means a low coefficient of variation, not a multiple of 16.7 ms: 48 Hz
 * and 40 Hz panels, and a variable-refresh display, are just as steady as 60 Hz.
 * A steady but slow cadence on a device with no GPU timer is ambiguous (a capped
 * display, or a GPU-bound scene), so the ladder tries one step down and keeps it
 * only if the cadence improves; otherwise it puts the level back and stops trying.
 */

export interface LadderSample {
  /** Seconds since the previous frame. */
  interval: number;
  /** Milliseconds the draw callback took on the main thread. */
  cpu: number;
  /** GPU milliseconds for the frame, or null without the timer query. */
  gpu: number | null;
}

export const LADDER_FRAMES = 30;
/** Mean draw cost (ms) above which the scene cannot hold 60 fps, so a level goes. */
export const COST_LIMIT_MS = 14;
/** Mean frame interval (ms) above which an unsteady cadence steps down (the spec's 20 ms). */
export const INTERVAL_LIMIT_MS = 20;
/** Gaps are clamped to this (s) before averaging, and counted rather than discarded. */
export const GAP_CLAMP = 0.1;
/** A gap longer than this (s) is a pause (hidden tab, parked loop): the window starts over. */
export const PAUSE_GAP = 0.25;
/** Intervals whose coefficient of variation (stddev / mean) is at most this are a steady cadence. */
export const STEADY_CV = 0.15;
/** A steady cadence slower than this (ms) with no GPU timer earns a trial step-down (40 Hz and slower). */
export const TRIAL_INTERVAL_MS = 24;
/** A trial is kept only if the mean interval falls to this share of what it was, or less. */
export const TRIAL_GAIN = 0.8;

const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** Coefficient of variation of the intervals: 0 for a metronome. */
export function variation(intervalsMs: readonly number[]): number {
  const m = mean(intervalsMs);
  if (m <= 0) return 0;
  return Math.sqrt(mean(intervalsMs.map((v) => (v - m) ** 2))) / m;
}

/** True when the intervals sit on one steady cadence, at whatever rate. */
export function steadyCadence(intervalsMs: readonly number[]): boolean {
  return variation(intervalsMs) <= STEADY_CV;
}

export type Verdict = "down" | "trial" | "hold";

const clamped = (samples: readonly LadderSample[]) => samples.map((s) => Math.min(s.interval, GAP_CLAMP) * 1000);

/**
 * "down" when the window of samples says the scene is too expensive for this
 * device, "trial" when the cadence is slow and steady but nothing says why (no
 * GPU timer), else "hold".
 */
export function decide(samples: readonly LadderSample[]): Verdict {
  if (samples.length === 0) return "hold";
  const timed = samples.filter((s) => s.gpu !== null);
  if (timed.length >= samples.length * 0.8) {
    return mean(timed.map((s) => s.cpu + s.gpu!)) > COST_LIMIT_MS ? "down" : "hold";
  }
  const intervals = clamped(samples);
  const average = mean(intervals);
  if (steadyCadence(intervals)) {
    // The cadence itself says nothing about cost; only the main thread can be judged outright.
    if (mean(samples.map((s) => s.cpu)) > COST_LIMIT_MS) return "down";
    return average > TRIAL_INTERVAL_MS ? "trial" : "hold";
  }
  return average > INTERVAL_LIMIT_MS ? "down" : "hold";
}

export interface Ladder {
  /**
   * Adds a frame. "down" once a full window says so, "up" when a trial step-down did
   * not improve the cadence and the level should come back. `canStepDown` is false at the
   * lowest level: a pending trial is still judged, but no new one starts.
   */
  push(sample: LadderSample, canStepDown?: boolean): "down" | "up" | "hold";
  /** Starts the window over (the loop parked, the tab hid, quality changed). */
  reset(): void;
  /** A trial step-down is waiting to be judged (keep pushing samples even at the lowest level). */
  readonly trialing: boolean;
}

export function createLadder(): Ladder {
  let window: LadderSample[] = [];
  let trial: { before: number } | null = null;
  let exhausted = false;
  return {
    get trialing() {
      return trial !== null;
    },
    push(sample, canStepDown = true) {
      if (sample.interval > PAUSE_GAP || sample.interval <= 0) {
        window = [];
        return "hold";
      }
      window.push(sample);
      if (window.length < LADDER_FRAMES) return "hold";
      const samples = window;
      window = [];
      const average = mean(clamped(samples));
      if (trial) {
        const { before } = trial;
        trial = null;
        if (average > before * TRIAL_GAIN) {
          exhausted = true;
          return "up";
        }
      }
      const verdict = decide(samples);
      if (!canStepDown) return "hold";
      if (verdict === "trial") {
        if (exhausted) return "hold";
        trial = { before: average };
        return "down";
      }
      return verdict;
    },
    reset() {
      window = [];
      trial = null;
    },
  };
}
