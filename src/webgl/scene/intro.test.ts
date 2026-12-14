import { describe, expect, it } from "vitest";
import { createLoader } from "../../motion/loader";
import { dur, intro } from "../../motion/tokens";
import { fillOrder, INTRO_END, introAt } from "./intro";

describe("intro schedule", () => {
  it("looks straight down with no light while loading", () => {
    const f = introAt(null);
    expect(f).toMatchObject({ phase: "load", tilt: 0, light: 0, wipe: 0, hover: false });
  });

  it("starts the tilt at L and finishes it after dur-6", () => {
    expect(introAt(0).tilt).toBe(0);
    expect(introAt(dur[6] / 2000).tilt).toBeGreaterThan(0.3);
    expect(introAt((dur[6] - 1) / 1000).tilt).toBeGreaterThan(0.99);
  });

  it("settles the layers 120 ms apart from L + 200", () => {
    expect(introAt((intro.settle - 1) / 1000).settle[0]).toBe(0);
    expect(introAt((intro.settle + 100) / 1000).settle[0]).toBeGreaterThan(0);
    expect(introAt((intro.settle + 100) / 1000).settle[1]).toBe(0);
    expect(introAt((intro.settle + intro.settleStagger + 100) / 1000).settle[1]).toBeGreaterThan(0);
  });

  it("wipes the floor from L + 500 and ignites the accent at L + 1200", () => {
    expect(introAt((intro.floor - 1) / 1000).wipe).toBe(0);
    expect(introAt((intro.floor + 200) / 1000).wipe).toBeGreaterThan(0);
    expect(introAt((intro.ignite - 1) / 1000).ignite).toBe(0);
    expect(introAt((intro.ignite + 45) / 1000).flash).toBeGreaterThan(0.4);
    expect(introAt((intro.ignite + 45) / 1000).ignite).toBeGreaterThan(0);
  });

  it("enables hover at L + 1400 and is finished by INTRO_END", () => {
    expect(introAt((intro.hover - 1) / 1000).hover).toBe(false);
    expect(introAt(intro.hover / 1000).hover).toBe(true);
    expect(introAt(INTRO_END / 1000).phase).toBe("done");
    expect(introAt(Infinity).phase).toBe("done");
  });
});

describe("fill order", () => {
  it("visits every cell once, a column at a time with the top layer first", () => {
    const order = fillOrder();
    expect(new Set(order).size).toBe(27);
    expect(order.slice(0, 3)).toEqual([18, 9, 0]);
  });
  it("holds the orange cell back to land last", () => {
    const order = fillOrder(24);
    expect(new Set(order).size).toBe(27);
    expect(order[26]).toBe(24);
    expect(order.slice(0, 3)).toEqual([18, 9, 0]);
  });
});

describe("loader", () => {
  it("never fills faster than the minimum, and fills fully once the work is done", () => {
    const loader = createLoader(27);
    loader.begin(10);
    loader.complete("fonts");
    loader.complete("compile");
    loader.complete("frame");
    expect(loader.step(10.1).filled).toBeLessThan(27);
    expect(loader.step(10.1).filled).toBeGreaterThan(0);
    const end = loader.step(10 + intro.min / 1000 + 0.01);
    expect(end.filled).toBe(27);
    expect(end.loadedAt).toBeCloseTo(10.61, 2);
  });

  it("waits for the work, up to the cap", () => {
    const loader = createLoader(27);
    loader.begin(0);
    loader.complete("compile");
    expect(loader.step(1).filled).toBe(9);
    expect(loader.step(2.4).loadedAt).toBeNull();
    expect(loader.step(intro.cap / 1000 + 0.01).filled).toBe(27);
  });

  it("counts the time the page already waited against the cap", () => {
    const loader = createLoader(27);
    loader.begin(0, 2.4);
    expect(loader.step(0.2).filled).toBe(27);
  });

  it("skips to the end at once", () => {
    const loader = createLoader(27);
    loader.begin(0);
    loader.skip();
    const s = loader.step(0.01);
    expect(s.filled).toBe(27);
    expect(s.loadedAt).toBe(-Infinity);
  });
});
