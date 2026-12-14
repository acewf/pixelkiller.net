import { describe, expect, it } from "vitest";
import { createRng } from "../scene/random";
import { onLine, reelOffsets, reelRun, SPIN_SECONDS, stepNudge, symbolAt } from "./gamesys";

const PIXEL = 0;
const line = (offsets: readonly number[]) => offsets.map((o, i) => onLine(o, i));

describe("the Gamesys reels", () => {
  it("draw the orange pixel once in every five rows of each reel, and four symbols of our own between", () => {
    for (let col = 0; col < 3; col++) {
      const reel = Array.from({ length: 10 }, (_, row) => symbolAt(row + 1, col));
      expect(reel.filter((s) => s === PIXEL)).toHaveLength(2);
      expect(new Set(reel)).toEqual(new Set([0, 1, 2, 3, 4]));
    }
  });

  it("settle on three orange pixels once the era is built", () => {
    expect(line(reelOffsets(1, -1, 0))).toEqual([PIXEL, PIXEL, PIXEL]);
    // On the way in they are still running, off the line.
    expect(line(reelOffsets(0.3, -1, 0)).every((s) => s === PIXEL)).toBe(false);
  });

  it("settle on three orange pixels after Spin, whenever the spin is read once it has run its time", () => {
    for (const t of [SPIN_SECONDS[2], SPIN_SECONDS[2] + 0.01, 3]) expect(line(reelOffsets(1, t, 0))).toEqual([PIXEL, PIXEL, PIXEL]);
    expect(line(reelOffsets(1, -1, 0))).toEqual([PIXEL, PIXEL, PIXEL]);
    // Mid-spin the reels are elsewhere.
    expect(reelOffsets(1, 0.4, 0).some((o) => Math.abs(o) > 0.5)).toBe(true);
  });

  it("land a run exactly, after a forward overshoot of a fraction of a row and a spring back", () => {
    for (const [rows, land] of [[10, 0.45], [20, 0.24], [18, 0.35], [4, 0.35]] as const) {
      expect(reelRun(rows, 0, land)).toBe(0);
      expect(reelRun(rows, 1, land)).toBeCloseTo(rows, 9);
      const path = Array.from({ length: 2001 }, (_, k) => reelRun(rows, k / 2000, land));
      const peak = Math.max(...path);
      expect(peak - rows, `${rows} rows`).toBeGreaterThan(0.02);
      expect(peak - rows).toBeLessThan(0.25);
      // No jump in speed where the steady run hands over to the landing.
      const steps = path.slice(1).map((v, k) => v - path[k]);
      for (let k = 1; k < steps.length; k++) expect(Math.abs(steps[k] - steps[k - 1])).toBeLessThan(1e-3 * rows);
    }
  });

  it("never roll a symbol back onto the line: the row on the line only moves forward, on Spin and on the way in", () => {
    const rows = (offsets: readonly number[]) => offsets.map((o) => Math.floor(1.5 + o));
    for (let i = 0; i < 3; i++) {
      // Spin, at 240 fps of wall clock, through to the end and after.
      let last = rows(reelOffsets(1, 0, 0))[i];
      let rolled = 0;
      for (let t = 0; t <= 2; t += 1 / 240) {
        const row = rows(reelOffsets(1, t, 0))[i];
        expect(row, `reel ${i} at ${t.toFixed(3)} s`).toBeLessThanOrEqual(last);
        rolled += last - row;
        last = row;
      }
      expect(rolled).toBeGreaterThanOrEqual(10);
      // The run in, scrubbed by the build.
      last = rows(reelOffsets(0, -1, 0))[i];
      for (let k = 0; k <= 1000; k++) {
        const row = rows(reelOffsets(k / 1000, -1, 0))[i];
        expect(row, `reel ${i} at settle ${k / 1000}`).toBeLessThanOrEqual(last);
        last = row;
      }
    }
  });

  it("come back to the line after any scroll nudge", () => {
    const r = createRng(28);
    for (let trial = 0; trial < 200; trial++) {
      let nudge = 0;
      // A burst of scrolling at a random speed for a random time, then a still page.
      const speed = 200 + r() * 6000;
      const frames = 1 + Math.floor(r() * 40);
      const dt = 1 / (30 + r() * 90);
      for (let i = 0; i < frames; i++) nudge = stepNudge(nudge, speed * (r() < 0.5 ? 1 : -1), dt);
      expect(nudge).toBeGreaterThanOrEqual(0);
      for (let i = 0; i < 600 && nudge !== 0; i++) {
        const next = stepNudge(nudge, 0, dt);
        // It settles on, never back (but for a hair: a rest just behind it).
        if (next !== 0) expect(next).toBeGreaterThan(nudge - 0.21);
        nudge = next;
      }
      expect(nudge, `trial ${trial}`).toBe(0);
      expect(line(reelOffsets(1, -1, nudge))).toEqual([PIXEL, PIXEL, PIXEL]);
    }
  });

  it("rest on the line at every whole nudge, whichever reel's gearing", () => {
    for (const n of [10, 20, 30, 70]) expect(line(reelOffsets(1, -1, n))).toEqual([PIXEL, PIXEL, PIXEL]);
  });
});
