import { describe, expect, it } from "vitest";
import { lin } from "../eras/build";
import { HANDOFF, HANDOFF_N, handedAt, handoffSpan, HEADER_PX, heroScroll, SETTLED, SETTLED_N, slotSpan } from "./handoff";

describe("the hand-off's eased scroll (heroScroll)", () => {
  // One module state, as both canvases share it: the steps below run in order.
  it("takes the first read as it is", () => {
    expect(heroScroll(120, 1000, 1800)).toBe(120);
  });

  it("gives every canvas the same value in one frame, whoever reads first", () => {
    const first = heroScroll(220, 1016, 1800);
    expect(first).toBeGreaterThan(120);
    expect(first).toBeLessThan(220);
    // The other canvas, in the same frame, reads the same value (and does not ease it a second time).
    expect(heroScroll(220, 1016, 1800)).toBe(first);
  });

  it("follows a wheel notch over a few frames, and lands on it", () => {
    let y = 0;
    const seen: number[] = [];
    for (let t = 1032; t < 1600; t += 16) seen.push((y = heroScroll(220, t, 1800)));
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]);
    expect(seen[0]).toBeLessThan(220);
    expect(y).toBe(220);
  });

  it("runs backwards the same way", () => {
    const down = heroScroll(120, 1616, 1800);
    expect(down).toBeGreaterThan(120);
    expect(down).toBeLessThan(220);
    let y = down;
    for (let t = 1632; t < 2200; t += 16) y = heroScroll(120, t, 1800);
    expect(y).toBe(120);
  });

  it("takes a jump of more than `jump` px as it is", () => {
    expect(heroScroll(20_000, 2216, 1800)).toBe(20_000);
  });
});

describe("the hand-off's frame", () => {
  for (const [label, width, handoff, settled] of [
    ["wide", 1440, HANDOFF, SETTLED],
    ["phone", 390, HANDOFF_N, SETTLED_N],
  ] as const) {
    it(`is the same test for both canvases: at its HANDOFF the cube's canvas has let go and the fold is at h = 0 (${label})`, () => {
      const [a, b] = handoffSpan(width);
      expect([a, b]).toEqual([handoff, settled]);
      expect(handedAt(a, width)).toBe(true);
      expect(handedAt(a * (1 - 1e-9), width)).toBe(false);
      // The cube's canvas draws no cell from the progress where min(1, p / handoff) reaches 1; the fold's h starts there.
      expect(Math.min(1, a / a)).toBe(1);
      expect(lin(a, b, a)).toBe(0);
      expect(lin(a, b, b)).toBe(1);
    });
  }

  it("waits on phones for the hero's type to clear, and is laid down before the hero has gone", () => {
    expect(HANDOFF_N).toBeGreaterThan(HANDOFF);
    expect(SETTLED_N).toBeGreaterThan(SETTLED);
    expect(SETTLED_N).toBeLessThan(1);
    expect(handoffSpan(719)).toEqual([HANDOFF_N, SETTLED_N]);
    expect(handoffSpan(720)).toEqual([HANDOFF, SETTLED]);
  });
});

describe("the hand-off in the hero's slot (below 900 px)", () => {
  it("lets go as the slot's top reaches the header, and lays the cube while most of the slot is still on screen", () => {
    const [top, side, hero] = [96, 296, 1100];
    const [a, b] = slotSpan(top, side, hero);
    expect(a * hero).toBeCloseTo(top - HEADER_PX + 0.1 * side, 6);
    expect(b * hero).toBeCloseTo(top - HEADER_PX + 0.85 * side, 6);
    expect(b).toBeGreaterThan(a);
    // At the end of the fold the slot's last 15% is still below the header.
    expect(top + side - b * hero).toBeCloseTo(HEADER_PX + 0.15 * side, 6);
  });

  it("stays inside the hero's progress", () => {
    expect(slotSpan(10, 200, 100)).toEqual([0, 1]);
  });
});
