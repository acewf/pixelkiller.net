import { describe, expect, it } from "vitest";
import { kill } from "../../motion/tokens";
import { backAt, backWindow, FX, killAt, makeShards, shardCount, shardPose, SPEC_TOTAL } from "./killFx";

const seq = (n: number) => {
  let i = 0;
  return () => ((i++ * 0.37 + n) % 1);
};

describe("killAt", () => {
  it("starts with the flash at full and ends it at 90 ms", () => {
    expect(killAt(0).flash).toBeCloseTo(1, 6);
    expect(killAt(45).flash).toBeGreaterThan(0.5);
    expect(killAt(45).flash).toBeLessThan(1);
    expect(killAt(90).flash).toBe(0);
    expect(killAt(89).wire).toBe(false);
    expect(killAt(90).wire).toBe(true);
  });

  it("shrinks and pushes the camera in over 180 ms, ease-in for the push", () => {
    expect(killAt(0).shrink).toBe(0);
    expect(killAt(180).shrink).toBeCloseTo(1, 6);
    expect(killAt(0).push).toBe(0);
    expect(killAt(180).push).toBeCloseTo(1, 6);
    expect(killAt(900).push).toBe(1);
    // ease-in: slower than linear at the start
    expect(killAt(60).push).toBeLessThan(60 / 180);
  });

  it("runs the ring 16 units across the floor over 1,100 ms and fades it out", () => {
    expect(killAt(0).ring).toBe(0);
    expect(killAt(1).ring).toBeGreaterThan(0.99);
    expect(killAt(100).ring).toBeGreaterThan(0.9);
    expect(killAt(100).ringRadius).toBeGreaterThan(0);
    expect(killAt(550).ring).toBeCloseTo(0.5, 6);
    expect(killAt(1100).ring).toBe(0);
    expect(killAt(1100).ringRadius).toBeCloseTo(FX.ringRadius, 6);
    const radii = [0, 200, 400, 800, 1100].map((t) => killAt(t).ringRadius);
    expect(radii).toEqual([...radii].sort((a, b) => a - b));
  });

  it("drops the light to 25% between 120 and 680 ms", () => {
    expect(killAt(0).light).toBe(1);
    expect(killAt(120).light).toBe(1);
    expect(killAt(680).light).toBeCloseTo(0.25, 6);
    expect(killAt(1400).light).toBeCloseTo(0.25, 6);
    expect(killAt(400).light).toBeLessThan(1);
    expect(killAt(400).light).toBeGreaterThan(0.25);
  });

  it("kicks the dust, then lets it settle, and finishes with the debris at 1,400 ms", () => {
    expect(killAt(0).kick).toBe(0);
    expect(killAt(280).kick).toBeCloseTo(1.6, 6);
    expect(killAt(1399).kick).toBeLessThan(0.01);
    expect(killAt(1400).kick).toBe(0);
    expect(killAt(0).debris).toBe(0);
    expect(killAt(700).debris).toBeCloseTo(0.5, 6);
    expect(killAt(1400).debris).toBe(-1);
    expect(killAt(1399).done).toBe(false);
    expect(killAt(1400).done).toBe(true);
  });

  it("scales every time with the controller's total: a later kill is the same shape, shorter", () => {
    const k = kill.later / SPEC_TOTAL;
    for (const t of [0, 45, 90, 180, 400, 680, 1100, 1300]) {
      const first = killAt(t, kill.first);
      const later = killAt(t * k, kill.later);
      expect(later.ring).toBeCloseTo(first.ring, 9);
      expect(later.light).toBeCloseTo(first.light, 9);
      expect(later.flash).toBeCloseTo(first.flash, 9);
      expect(later.debris).toBeCloseTo(first.debris, 9);
    }
    expect(killAt(kill.later * (1400 / 1500) + 1e-6, kill.later).done).toBe(true);
    expect(killAt(kill.later * (1400 / 1500) - 1, kill.later).done).toBe(false);
  });

  it("treats a negative time as the start", () => {
    expect(killAt(-50)).toEqual(killAt(0));
  });
});

describe("backAt", () => {
  it("holds the dip until 300 ms, relights over 900 and eases the camera out with it", () => {
    expect(backAt(0).light).toBeCloseTo(0.25, 6);
    expect(backAt(300).light).toBeCloseTo(0.25, 6);
    expect(backAt(300).push).toBe(1);
    expect(backAt(750).light).toBeGreaterThan(0.25);
    expect(backAt(750).light).toBeLessThan(1);
    expect(backAt(1200).light).toBe(1);
    expect(backAt(1200).push).toBe(0);
    expect(backAt(1199).done).toBe(false);
    expect(backAt(1200).done).toBe(true);
  });

  it("scales with the controller's total", () => {
    const k = kill.later / SPEC_TOTAL;
    expect(backAt(1200 * k + 1e-6, kill.later).done).toBe(true);
    expect(backAt(750 * k, kill.later).light).toBeCloseTo(backAt(750).light, 9);
    expect(backWindow(kill.later).from).toBeCloseTo(300 * k, 9);
    expect(backWindow(kill.first)).toEqual({ from: 300, to: 1200 });
  });
});

describe("shards", () => {
  it("throws 10 at Q2, half as many at Q1, none at Q0, and never more than there are slots", () => {
    expect(shardCount(2)).toBe(10);
    expect(shardCount(1)).toBe(5);
    expect(shardCount(0)).toBe(0);
    expect(shardCount(2)).toBeGreaterThanOrEqual(8);
    expect(shardCount(2)).toBeLessThanOrEqual(12);
  });

  it("is the same burst for the same seed", () => {
    expect(makeShards(12, seq(0.2))).toEqual(makeShards(12, seq(0.2)));
  });

  it("flies out from the cell, falls, and is gone at the end", () => {
    const [s] = makeShards(1, seq(0.3));
    expect(shardPose(s, 0).offset.map(Math.abs)).toEqual([0, 0, 0]);
    const mid = shardPose(s, 0.4);
    expect(Math.hypot(mid.offset[0], mid.offset[2])).toBeGreaterThan(0.5);
    expect(shardPose(s, 1).scale).toBeCloseTo(0, 6);
    expect(shardPose(s, 0.1).scale).toBeGreaterThan(shardPose(s, 0.9).scale);
  });
});
