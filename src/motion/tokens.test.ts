import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { bezier, dur, ease, grainCycle, scrambleAt, stagger, staggerLine } from "./tokens";

const css = readFileSync(join(__dirname, "../app/globals.css"), "utf8");
const token = (name: string) => new RegExp(`--pk-${name}:\\s*([^;]+);`).exec(css)?.[1].trim();

describe("CSS and TypeScript tokens agree", () => {
  it.each(Object.entries(ease))("ease %s", (name, curve) => {
    expect(token(`ease-${name}`)).toBe(`cubic-bezier(${curve.join(", ")})`);
  });
  it.each(Object.entries(dur))("dur %s", (n, ms) => {
    expect(token(`dur-${n}`)).toBe(`${ms}ms`);
  });
  it("stagger", () => {
    expect(token("stagger")).toBe(`${stagger}ms`);
    expect(token("stagger-line")).toBe(`${staggerLine}ms`);
  });
  it("grain cycle", () => {
    expect(token("grain-cycle")).toBe(`${grainCycle}ms`);
  });
});

describe("bezier", () => {
  it("pins the ends and rises monotonically for ease-out", () => {
    expect(bezier(ease.out, 0)).toBe(0);
    expect(bezier(ease.out, 1)).toBe(1);
    expect(bezier(ease.out, 0.1)).toBeGreaterThan(0.1);
  });
  it("snap overshoots", () => {
    const peak = Math.max(...Array.from({ length: 50 }, (_, i) => bezier(ease.snap, i / 50)));
    expect(peak).toBeGreaterThan(1);
  });
});

describe("scrambleAt", () => {
  const fixed = () => 0;
  it("keeps length, spaces and punctuation, settles left to right", () => {
    const text = "CELL 05 · LEDGER";
    expect(scrambleAt(text, 0, fixed)).toHaveLength(text.length);
    expect(scrambleAt(text, 0, fixed)[4]).toBe(" ");
    expect(scrambleAt(text, 0.5, fixed).slice(0, 8)).toBe(text.slice(0, 8));
    expect(scrambleAt(text, 1, fixed)).toBe(text);
  });
});
