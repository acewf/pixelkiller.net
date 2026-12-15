import { describe, expect, it } from "vitest";
import { cellDelay } from "./build";
import { CUBES, cubeGate, eqLevels, ORANGE_PAD, padLevels, PERIOD, scrollTurn } from "./pkage";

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

/** The most flashes any pad makes in any one second of a 60 fps run, the beat's clock running from `start`. */
function worstSecond(seconds: number, start: number): number {
  const fps = 60;
  const frames = Math.round(seconds * fps);
  const series = Array.from({ length: 9 }, () => [] as number[]);
  let t = start;
  const pads = new Float32Array(9);
  for (let f = 0; f < frames; f++) {
    t += 1 / fps;
    padLevels(t, pads);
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
      expect(padLevels(k * PERIOD + 1e-6)[4]).toBeGreaterThan(0.5);
      expect(padLevels((k + 0.9) * PERIOD)[4]).toBeLessThan(0.01 + 0.12);
    }
    // The orange pad is the plan's orange cell, in its own colour: never flashed.
    for (let t = 0; t < 5; t += 0.05) expect(padLevels(t)[ORANGE_PAD]).toBe(0);
  });

  it("flashes no pad more than three times in any second (WCAG 2.3.1)", () => {
    for (const start of [0, 0.13, 0.31, 0.47]) expect(worstSecond(3, start)).toBeLessThanOrEqual(3);
  });

  it("keeps the equaliser's bars between 0 and 1, low when idle and higher with scroll speed", () => {
    for (let t = 0; t < 10; t += 0.07) {
      for (const v of eqLevels(t, 0.3)) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(0.6);
      }
      for (const v of eqLevels(t, 0.8)) expect(v).toBeLessThanOrEqual(1);
    }
    const sum = (levels: Float32Array) => levels.reduce((s, v) => s + v, 0);
    expect(sum(eqLevels(3, 0.8))).toBeGreaterThan(sum(eqLevels(3, 0.3)));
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
