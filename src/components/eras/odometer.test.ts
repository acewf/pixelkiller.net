import { describe, expect, it } from "vitest";
import { site } from "@/content/site";
import { eraYear, lineReads, numeralColor, NUMERAL_MIN, rollDigits } from "./odometer";
import { contrast, ERAS } from "@/theme/eras";

const { chapters } = site.career;
const ramp = (i: number) => {
  const from = chapters[i];
  const to = chapters[i + 1];
  return to.light ? { era: to, dir: "dawn" as const } : from.light ? { era: from, dir: "dusk" as const } : null;
};

describe("year odometer", () => {
  it("reads the eras' years from career.ts, newest first", () => {
    expect(chapters.map(eraYear)).toEqual([2026, 2025, 2018, 2015, 2014, 2013, 2010, 2007, 2004]);
  });

  it("rolls each digit downward and wraps 0 to 9", () => {
    expect(rollDigits(2026, 2025)).toEqual([[2], [0], [2], [6, 5]]);
    expect(rollDigits(2010, 2007)).toEqual([[2], [0], [1, 0], [0, 9, 8, 7]]);
    expect(rollDigits(2013, 2010).at(-1)).toEqual([3, 2, 1, 0]);
  });

  it("reads: the mono line at 4.5:1 under every corridor, and a numeral colour is always found", () => {
    for (let i = 0; i < chapters.length - 1; i++) {
      const r = ramp(i);
      expect(lineReads(r)).toBe(true);
      expect(numeralColor(chapters[i + 1], r)).toMatch(/^#/);
    }
  });

  it("keeps the accent where it reads, and falls back where it does not", () => {
    const i = chapters.findIndex((c) => c.id === "nutri-ventures") - 1;
    const c = numeralColor(chapters[i + 1], ramp(i));
    expect(contrast(c, "#07080a")).toBeGreaterThanOrEqual(NUMERAL_MIN);
  });

  it("reads across the grounds of both eras beside a plain corridor", () => {
    for (let i = 0; i < chapters.length - 1; i++) {
      if (ramp(i)) continue;
      const c = numeralColor(chapters[i + 1], null, chapters[i]);
      for (const ground of ["#07080a", ERAS[chapters[i].id].tint]) expect(contrast(c, ground)).toBeGreaterThanOrEqual(NUMERAL_MIN);
    }
  });
});
