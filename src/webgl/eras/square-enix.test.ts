import { describe, expect, it } from "vitest";
import { ORDER, platesAt, relicAt } from "./square-enix";

/** The orange plate's cell, row by row from the back left. */
const ORANGE = 6;

describe("Square Enix: the plates and the relic, by section progress", () => {
  for (const third of [0.35, 0.6, 0.8]) {
    it(`press in order, the orange plate last as the third row enters (at ${third}), then the relic rises`, () => {
      const pressedAt = new Array<number>(9).fill(-1);
      for (let k = 0; k <= 1000; k++) {
        const t = k / 1000;
        platesAt(t, third).forEach((v, cell) => {
          if (v >= 0.5 && pressedAt[cell] < 0) pressedAt[cell] = t;
        });
      }
      expect([...ORDER].sort((a, b) => pressedAt[a] - pressedAt[b])).toEqual(ORDER);
      expect(ORDER[8]).toBe(ORANGE);
      expect(Math.max(...pressedAt)).toBe(pressedAt[ORANGE]);
      // The orange plate is fully down as the third row enters, and up until the plates before it are down.
      expect(platesAt(third, third)[ORANGE]).toBe(1);
      expect(platesAt(third - 0.04, third)[ORANGE]).toBe(0);
      expect(platesAt(third, third).every((v) => v === 1)).toBe(true);
      // The relic rises only once the orange plate is down.
      expect(relicAt(third, third)).toBe(0);
      expect(relicAt(third + 0.05, third)).toBeGreaterThan(0);
      expect(relicAt(third + 0.1, third)).toBe(1);
    });
  }

  it("is a pure function of scroll: nothing pressed at the top, all pressed and the relic up at the bottom", () => {
    expect(platesAt(0, 0.6).every((v) => v === 0)).toBe(true);
    expect(platesAt(1, 0.6).every((v) => v === 1)).toBe(true);
    expect(relicAt(0, 0.6)).toBe(0);
    expect(relicAt(1, 0.6)).toBe(1);
    const down = Array.from({ length: 200 }, (_, i) => platesAt(i / 199, 0.6));
    const up = Array.from({ length: 200 }, (_, i) => platesAt((199 - i) / 199, 0.6)).reverse();
    expect(up).toEqual(down);
  });
});
