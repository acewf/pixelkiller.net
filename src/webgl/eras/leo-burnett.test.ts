import { describe, expect, it } from "vitest";
import { career } from "../../content/career";
import { clamp01, hAt, hSpan, wAt, type Extent } from "./build";
import { MORPH_SECONDS, stepMorph, tableAngle } from "./leo-burnett";

/** Work laid out as shipped (as build.test.ts lays it out): each era a screen tall plus a row, then its corridor. */
function layout(vh: number, narrow: boolean): Extent[] {
  let y = 2 * vh;
  return career.chapters.map((ch, i) => {
    const top = y;
    const bot = top + vh + 180;
    const light = ch.light || career.chapters[i + 1]?.light;
    y = bot + (light ? (narrow ? 1 : 1.15) : narrow ? 0.7 : 0.85) * vh;
    return { top, bot, ...(ch.id === "gamesys" ? { tail: 0.8 } : ch.id === "nutri-ventures" ? { lead: 0.9 } : {}) };
  });
}

describe("Leo Burnett: the turntable", () => {
  for (const [vh, narrow] of [
    [900, false],
    [844, true],
  ] as const) {
    it(`is at angle 0 whenever a hand-over touching the era is in flight (${vh} px tall)`, () => {
      const eras = layout(vh, narrow);
      const i = career.chapters.findIndex((c) => c.id === "leo-burnett");
      const e = eras[i];
      const spans = [hSpan(eras[i - 1], e, vh), hSpan(e, eras[i + 1], vh)];
      let flying = 0;
      let turned = 0;
      for (let c = e.top - 2 * vh; c < e.bot + 2 * vh; c += 2) {
        const angle = tableAngle(wAt(e, c, vh), clamp01((c - e.top) / (e.bot - e.top)));
        if (spans.some((s) => hAt(s, c) > 0 && hAt(s, c) < 1)) {
          flying++;
          expect(angle, `at ${c}`).toBe(0);
        }
        if (angle > 0.1) turned++;
      }
      expect(flying).toBeGreaterThan(100);
      expect(turned).toBeGreaterThan(100);
    });
  }

  it("makes one turn over the section, from 0 back to 0", () => {
    expect(tableAngle(1, 0)).toBe(0);
    expect(tableAngle(1, 0.5)).toBeCloseTo(Math.PI, 6);
    expect(tableAngle(1, 1)).toBe(0);
    for (let k = 0; k <= 100; k++) {
      const a = tableAngle(1, k / 100);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(2 * Math.PI);
    }
  });
});

describe("Leo Burnett: the morph", () => {
  it("runs on the wall clock: the car in 1.2 s, however the frames fall", () => {
    let x = 0;
    let t = 0;
    while (x < 1 - 1e-9) {
      x = stepMorph(x, 1, 0.05, true);
      t += 0.05;
    }
    expect(t).toBeCloseTo(MORPH_SECONDS, 5);
    expect(stepMorph(x, 1, 0.05, true)).toBe(1);
    expect(stepMorph(0, 1, 0.6, true)).toBeCloseTo(0.5, 6);
    expect(stepMorph(0, 1, 5, true)).toBe(1);
  });

  it("runs back when pressed again mid-way", () => {
    let x = stepMorph(0, 1, 0.48, true);
    expect(x).toBeCloseTo(0.4, 6);
    x = stepMorph(x, 0, 0.24, true);
    expect(x).toBeCloseTo(0.2, 6);
  });

  it("never runs while a hand-over may be in flight: mid-way it finishes at once, at rest it waits", () => {
    expect(stepMorph(0.4, 1, 0.016, false)).toBe(1);
    expect(stepMorph(0.4, 0, 0.016, false)).toBe(0);
    expect(stepMorph(0, 1, 0.016, false)).toBe(0);
    expect(stepMorph(1, 0, 0.016, false)).toBe(1);
  });
});
