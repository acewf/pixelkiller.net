import { describe, expect, it } from "vitest";
import { cellDelay } from "./build";
import { GROOVE } from "../../audio/synth";
import { CUBES, cubeGate, DROP_COOL, DROP_REST, eqLevels, ORANGE_PAD, padLevels, PERIOD, scrollTurn, TURN_STEP } from "./pkage";

/** A pad flashes when its light rises through 0.5, and may flash again once it has fallen under 0.3. */
function flashes(levels: number[]): number[] {
  const at: number[] = [];
  let armed = true;
  levels.forEach((v, i) => {
    if (armed && v >= 0.5) {
      at.push(i);
      armed = false;
    } else if (v < 0.3) armed = true;
  });
  return at;
}

/**
 * The most flashes any pad makes in any one second of a 60 fps run, given when the visitor presses Play. The beat's
 * clock runs from `start` and restarts at every drop, as the era's does.
 */
function worstSecond(seconds: number, start: number, presses: number[]): number {
  const fps = 60;
  const frames = Math.round(seconds * fps);
  const series = Array.from({ length: 9 }, () => [] as number[]);
  let drop = Infinity;
  let t = start;
  const pads = new Float32Array(9);
  for (let f = 0; f < frames; f++) {
    t += 1 / fps;
    drop += 1 / fps;
    // The toy's rule: a press drops the beat only once the last drop has cooled.
    if (presses.some((p) => Math.abs(p - f / fps) < 0.5 / fps) && drop >= DROP_COOL) drop = t = 0;
    padLevels(t, drop, 1, pads);
    pads.forEach((v, i) => series[i].push(v));
  }
  let worst = 0;
  for (const s of series) {
    const at = flashes(s);
    for (const a of at) worst = Math.max(worst, at.filter((b) => b >= a && b < a + fps).length);
  }
  return worst;
}

describe("Pkage: the beat", () => {
  it("is 124 BPM: the kick lights the centre pad at the top of every beat and decays within it", () => {
    expect(60 / PERIOD).toBeCloseTo(124, 0);
    for (const k of [0, 1, 7, 30]) {
      expect(padLevels(k * PERIOD + 1e-6, Infinity, 1)[4]).toBeCloseTo(1, 3);
      expect(padLevels((k + 0.9) * PERIOD, Infinity, 1)[4]).toBeLessThan(0.01 + 0.12);
    }
    // The orange pad is the drop's own colour: never flashed.
    for (let t = 0; t < 5; t += 0.05) expect(padLevels(t, t % 1, 1)[ORANGE_PAD]).toBe(0);
  });

  it("a drop lights every pad once and holds the beat for two beats", () => {
    const at0 = padLevels(0.2, 0, 1);
    for (let i = 0; i < 9; i++) if (i !== ORANGE_PAD) expect(at0[i]).toBe(1);
    expect(DROP_REST).toBeCloseTo(2 * PERIOD, 9);
    const held = padLevels(10, DROP_REST * 0.9, 1);
    expect(Math.max(...held)).toBeLessThan(0.5);
  });

  it("flashes no pad more than three times in any second (WCAG 2.3.1), however often Play is pressed", () => {
    for (const start of [0, 0.13, 0.31, 0.47]) {
      expect(worstSecond(3, start, [])).toBeLessThanOrEqual(3);
      expect(worstSecond(3, start, [0.2])).toBeLessThanOrEqual(3);
      // Mashing the button: a press every tenth of a second.
      expect(worstSecond(3, start, Array.from({ length: 30 }, (_, i) => i * 0.1))).toBeLessThanOrEqual(3);
      expect(worstSecond(3, start, [0.1, 1.31, 2.52])).toBeLessThanOrEqual(3);
    }
  });

  it("keeps the equaliser's bars between 0 and 1, low when idle and peaking on a drop", () => {
    for (let t = 0; t < 10; t += 0.07)
      for (const v of eqLevels(t, 0.3, Infinity)) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(0.6);
      }
    expect(Math.min(...eqLevels(3, 0.3, 0))).toBe(1);
  });
});

describe("Pkage: the pyramid", () => {
  it("is nine cubes on the plan's squares, four on them, one on top", () => {
    expect(CUBES).toHaveLength(14);
    expect(CUBES.slice(0, 9).map((c) => [c[0], c[2]])).toEqual([-1, 0, 1].flatMap((z) => [-1, 0, 1].map((x) => [x, z])));
    expect(new Set(CUBES.map((c) => c[1].toFixed(3))).size).toBe(3);
  });

  it("gates each upper cube at the last cell under it to let go and to land, a base cube at its own", () => {
    CUBES.forEach((c, i) => {
      const g = cubeGate(c);
      if (i < 9) expect(g).toEqual([c[0], c[2]]);
      else
        for (const dx of [-0.38, 0.38])
          for (const dz of [-0.38, 0.38]) expect(cellDelay(...g)).toBeGreaterThanOrEqual(cellDelay(Math.floor(c[0] + dx + 0.5), Math.floor(c[2] + dz + 0.5)));
    });
  });

  it("turns the cubes on Play a sixteenth apart, on the steps the sound's groove ticks them", () => {
    expect(TURN_STEP).toBeCloseTo(PERIOD / 4, 9);
    expect(GROOVE.step).toBeCloseTo(TURN_STEP, 9);
    expect(GROOVE.turns).toBe(CUBES.length);
  });

  it("turns the cubes one after another through the section, and every one faces front at both ends", () => {
    for (let i = 0; i < 14; i++) {
      expect(scrollTurn(0.05, i)).toBe(0);
      expect(scrollTurn(0.97, i)).toBe(0);
    }
    for (let i = 0; i < 14; i++) expect(scrollTurn(0.7, i), `cube ${i}`).toBe(1);
    const firstTurned = (i: number) => Array.from({ length: 200 }, (_, k) => k / 200).find((p) => scrollTurn(p, i) > 0.5)!;
    for (let i = 1; i < 14; i++) expect(firstTurned(i)).toBeGreaterThan(firstTurned(i - 1));
  });
});
