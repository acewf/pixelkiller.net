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
 * Steady means most intervals sit near their median, not a multiple of 16.7 ms: 48 Hz
 * and 40 Hz panels, and a variable-refresh display, are just as steady as 60 Hz.
 * A steady but slow cadence on a device with no GPU timer is ambiguous (a capped
 * display, or a GPU-bound scene), so the ladder tries one step down and keeps it
 * only if the cadence improves; otherwise it puts the level back and stops trying.
 *
 * An unsteady cadence is no better evidence that resolution is the cause: on a phone the page's own work during a touch
 * scroll (a restyle, a raster) made every late frame, the GPU was idle, and two permanent steps took the scene to its
 * lowest resolution for nothing. So that step is a trial as well, put back unless it helps, and intervals alone step
 * nothing down while the page scrolls (`moved` on most of a window's frames): what a scroll costs is the page's.
 */

export interface LadderSample {
  /** Seconds since the previous frame. */
  interval: number;
  /** Milliseconds the draw callback took on the main thread. */
  cpu: number;
  /** GPU milliseconds for the frame, or null without the timer query. */
  gpu: number | null;
  /** The page's scroll position changed since the previous frame. */
  moved?: boolean;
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
/** A steady cadence slower than this (ms) with no GPU timer earns a trial step-down (40 Hz and slower). */
export const TRIAL_INTERVAL_MS = 24;
/** A trial is kept only if the median interval falls to this share of what it was, or less. */
export const TRIAL_GAIN = 0.8;
/**
 * An interval longer than this (ms) is a late frame: a dropped frame at 60 Hz, and still
 * a clear stutter at 120 Hz (where a normal frame is 8.3 ms), so it is absolute, not a multiple of the cadence.
 * Half a millisecond over 25: a steady 40 Hz, and three refreshes of a 120 Hz panel, are 25 ms give or take the timer.
 */
export const LATE_FRAME_MS = 25.5;
/** This share of late frames is visible stutter even when the median is perfect (a phone: 85% at 16.7, 15% at 33-50). */
export const LATE_SHARE_LIMIT = 0.12;
/** A trial is also kept when it cuts the late share to this fraction of what it was, or less (a third fewer). */
export const TRIAL_LATE_GAIN = 2 / 3;
/**
 * After a one-time load lands (an era's module linked, its model uploaded or cut), the ladder does not judge for this
 * long (ms): on a phone those hitches came in the windows that stepped a capable device down to Q1, and they are not
 * what the scene costs.
 */
export const LOAD_QUIET_MS = 600;

const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** An interval counts as on the cadence when it is within this share of the median. */
export const STEADY_BAND = 0.15;
/** This share of the intervals must be on the cadence for it to count as steady. */
export const STEADY_SHARE = 0.8;

const median = (values: readonly number[]) => [...values].sort((x, y) => x - y)[Math.floor(values.length / 2)] ?? 0;

/**
 * True when the intervals sit on one steady cadence, at whatever rate (60, 48, 40, 30 Hz ...).
 * Robust to hitches: a few long frames (a GC pause, a tab switch) do not make a 60 Hz window
 * unsteady, because only the share of intervals near the median counts.
 */
export function steadyCadence(intervalsMs: readonly number[]): boolean {
  if (intervalsMs.length === 0) return true;
  const m = median(intervalsMs);
  const near = intervalsMs.filter((v) => Math.abs(v - m) <= m * STEADY_BAND).length;
  return near / intervalsMs.length >= STEADY_SHARE;
}

export type Verdict = "down" | "trial" | "hold";

const lateShare = (intervalsMs: readonly number[]) =>
  intervalsMs.length === 0 ? 0 : intervalsMs.filter((v) => v > LATE_FRAME_MS).length / intervalsMs.length;

const clamped = (samples: readonly LadderSample[]) => samples.map((s) => Math.min(s.interval, GAP_CLAMP) * 1000);

/** True when the cadence is unsteady and slow on average: heavy jank, or a slow device. */
const heavyJank = (intervalsMs: readonly number[]) => !steadyCadence(intervalsMs) && mean(intervalsMs) > INTERVAL_LIMIT_MS;

/** True when the page scrolled in more than half of the window's frames. */
export const scrollActivity = (samples: readonly LadderSample[]) => samples.filter((s) => s.moved).length > samples.length / 2;

/**
 * "down" when the window of samples says the scene is too expensive for this
 * device (what a frame costs), "trial" when only the cadence says so (slow and
 * steady, or unsteady, with no GPU timer to say why), else "hold".
 */
export function decide(samples: readonly LadderSample[]): Verdict {
  if (samples.length === 0) return "hold";
  const timed = samples.filter((s) => s.gpu !== null);
  if (timed.length >= samples.length * 0.8) {
    return mean(timed.map((s) => s.cpu + s.gpu!)) > COST_LIMIT_MS ? "down" : "hold";
  }
  const intervals = clamped(samples);
  const typical = median(intervals);
  const average = mean(intervals);
  if (steadyCadence(intervals)) {
    // The cadence itself says nothing about cost; only the main thread can be judged outright.
    if (mean(samples.map((s) => s.cpu)) > COST_LIMIT_MS) return "down";
    // The median hides jank on a steady cadence: enough late frames earn a trial too.
    return typical > TRIAL_INTERVAL_MS || lateShare(intervals) >= LATE_SHARE_LIMIT ? "trial" : "hold";
  }
  // Unsteady: judge by the mean, so heavy jank (a quarter of the frames at 33 ms) is not hidden by the median.
  return average > INTERVAL_LIMIT_MS || lateShare(intervals) >= LATE_SHARE_LIMIT ? "trial" : "hold";
}

export interface Ladder {
  /**
   * Adds a frame. "down" once a full window says so (for good when a frame's cost says it, as a trial when only the
   * cadence does), "up" when a trial step-down did
   * not improve the cadence and the level should come back. `canStepDown` is false at the
   * lowest level: a pending trial is still judged, but no new one starts.
   */
  push(sample: LadderSample, canStepDown?: boolean): "down" | "up" | "hold";
  /** Starts the window over (the loop parked, the tab hid, quality changed). */
  reset(): void;
  /** A trial step-down is waiting to be judged (keep pushing samples even at the lowest level). */
  readonly trialing: boolean;
}

/**
 * True when "trial" was earned by late frames alone (the cadence is not what is slow). Those windows are chosen for
 * being bad, so the next one is usually calmer whatever the ladder does (a fling ends mid-trial); a late-share
 * trial therefore needs two bad windows in a row, and runs at most once per ladder (kept or put back). Heavy jank
 * (unsteady and slow on average) needs the two windows too, and may be tried again only after a step that was kept.
 */
const lateDriven = (intervalsMs: readonly number[]) =>
  !(steadyCadence(intervalsMs) && median(intervalsMs) > TRIAL_INTERVAL_MS);

export function createLadder(): Ladder {
  let window: LadderSample[] = [];
  let trial: { before: number; mean: number; late: number; byLate: boolean; heavy: boolean } | null = null;
  /** A slow-cadence trial was put back: the cadence is the device's, so no trial of either kind starts again. */
  let exhausted = false;
  /**
   * A late-share trial has run, kept or put back: late frames start no second one. The slow-cadence trial stays live (a
   * fling that outlasted the trial says nothing about a capped display), as does the cpu "down".
   */
  let lateSpent = false;
  /** The previous full window earned a late-share trial. */
  let lateStreak = false;
  return {
    get trialing() {
      return trial !== null;
    },
    push(sample, canStepDown = true) {
      if (sample.interval > PAUSE_GAP || sample.interval <= 0) {
        window = [];
        lateStreak = false;
        return "hold";
      }
      window.push(sample);
      if (window.length < LADDER_FRAMES) return "hold";
      const samples = window;
      window = [];
      const intervals = clamped(samples);
      const average = median(intervals);
      const late = lateShare(intervals);
      if (scrollActivity(samples)) {
        // The page is scrolling: its intervals are the page's cost as much as the scene's, so they neither start a
        // trial nor judge one (a pending trial waits for a window at rest). What a frame costs still counts.
        lateStreak = false;
        return canStepDown && !trial && decide(samples) === "down" ? "down" : "hold";
      }
      if (trial) {
        const { before, mean: meanBefore, late: lateBefore, byLate, heavy } = trial;
        trial = null;
        lateStreak = false;
        if (heavy) {
          // Heavy jank: kept when a third of the late frames are gone, or the frames come a fifth sooner on average (a
          // slow device, whose every frame is late at either level). Put back otherwise, and not tried again. With no
          // late frame to lose (a variable-refresh panel wandering between 17 and 24 ms), only the average can keep it.
          const fewerLate = lateBefore > 0 && late <= lateBefore * TRIAL_LATE_GAIN;
          if (!fewerLate && mean(intervals) > meanBefore * TRIAL_GAIN) {
            lateSpent = true;
            return "up";
          }
        } else if (byLate) {
          // A calmer window alone proves nothing. Keep only when the stutter is really gone (below the trigger) and a
          // third fewer than the window that earned the step.
          lateSpent = true;
          if (late > lateBefore * TRIAL_LATE_GAIN || late >= LATE_SHARE_LIMIT) return "up";
        } else if (average > before * TRIAL_GAIN) {
          // A slow-cadence trial is judged by the median alone: at a steady 40 Hz no frame is late (25 ms is not over
          // LATE_FRAME_MS), so a late-share test would never put the level back and each window would step again.
          exhausted = true;
          return "up";
        }
      }
      const verdict = decide(samples);
      if (!canStepDown) {
        lateStreak = false;
        return "hold";
      }
      if (verdict === "trial") {
        const byLate = lateDriven(intervals);
        const heavy = heavyJank(intervals);
        if (exhausted || (byLate && lateSpent)) return "hold";
        // Two bad windows in a row, heavy or not: one bad window is as often followed by a calmer one whatever the
        // ladder does, and a trial judged against it would be kept for nothing.
        if (byLate && !lateStreak) {
          lateStreak = true;
          return "hold";
        }
        lateStreak = false;
        trial = { before: average, mean: mean(intervals), late, byLate, heavy };
        return "down";
      }
      lateStreak = false;
      return verdict;
    },
    reset() {
      // A pending trial survives: the next full window judges it (a parked or hidden loop must not
      // leave a half-judged step-down in place, nor ratchet a capped device down one level per park).
      window = [];
      lateStreak = false;
    },
  };
}
