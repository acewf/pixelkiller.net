/**
 * The quality ladder's decision: when to step down a level. Pure, so it can be
 * tested with synthetic samples.
 *
 * Frame cadence alone is a bad signal: a 30 Hz-capped device (Energy Saver, Low
 * Power) draws a cheap scene every 33 ms, and a 10 fps device that stalls has
 * gaps no window can average. So the decision rests on what a frame costs
 * (main-thread draw time plus GPU time where the timer query exists), and falls
 * back to the interval between frames only when that interval is not a steady
 * vsync multiple (16.7, 33.3, 50 ms ...), which is what a slow device looks like.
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

const VSYNC_MS = 1000 / 60;

/** True when the intervals sit on one steady vsync multiple (30 Hz, 60 Hz, 20 Hz ...). */
function steadyCadence(intervalsMs: number[]): boolean {
  const sorted = [...intervalsMs].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const multiple = Math.round(median / VSYNC_MS);
  if (multiple < 1 || Math.abs(median - multiple * VSYNC_MS) > VSYNC_MS * 0.12) return false;
  const near = intervalsMs.filter((ms) => Math.abs(ms - median) <= median * 0.15).length;
  return near / intervalsMs.length >= 0.8;
}

/** "down" when the window of samples says the scene is too expensive for this device, else "hold". */
export function decide(samples: readonly LadderSample[]): "down" | "hold" {
  if (samples.length === 0) return "hold";
  const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
  const timed = samples.filter((s) => s.gpu !== null);
  if (timed.length >= samples.length * 0.8) {
    return mean(timed.map((s) => s.cpu + s.gpu!)) > COST_LIMIT_MS ? "down" : "hold";
  }
  const intervals = samples.map((s) => Math.min(s.interval, GAP_CLAMP) * 1000);
  if (steadyCadence(intervals)) {
    // A steady 60/30 Hz cadence says nothing about cost; only the main thread can be judged.
    return mean(samples.map((s) => s.cpu)) > COST_LIMIT_MS ? "down" : "hold";
  }
  return mean(intervals) > INTERVAL_LIMIT_MS ? "down" : "hold";
}

export interface Ladder {
  /** Adds a frame. Returns "down" once a full window says so. */
  push(sample: LadderSample): "down" | "hold";
  /** Starts the window over (the loop parked, the tab hid, quality changed). */
  reset(): void;
}

export function createLadder(): Ladder {
  let window: LadderSample[] = [];
  return {
    push(sample) {
      if (sample.interval > PAUSE_GAP || sample.interval <= 0) {
        window = [];
        return "hold";
      }
      window.push(sample);
      if (window.length < LADDER_FRAMES) return "hold";
      const verdict = decide(window);
      window = [];
      return verdict;
    },
    reset() {
      window = [];
    },
  };
}
