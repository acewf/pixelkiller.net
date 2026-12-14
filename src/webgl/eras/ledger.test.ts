import { describe, expect, it } from "vitest";
import { chainLength, CHECK, CONFIRM_SECONDS, confirmed, startConfirm, stepConfirm, tickPops, type Confirm } from "./ledger";

const idle: Confirm = { confirming: false, ring: 0, ok: 0, hold: 0, blocks: 0 };

describe("Ledger's confirm on the device", () => {
  it("fills the ring over 900 ms of wall clock, however the frames fall", () => {
    expect(CONFIRM_SECONDS).toBe(0.9);
    // Even frames, and the same time in a few long ones: the ring is in the same place.
    let a = startConfirm(idle);
    for (let i = 0; i < 27; i++) a = stepConfirm(a, 1 / 60, false);
    let b = startConfirm(idle);
    for (const real of [0.2, 0.2, 0.05]) b = stepConfirm(b, real, false);
    expect(a.ring).toBeCloseTo(0.5, 5);
    expect(b.ring).toBeCloseTo(0.5, 5);
    for (let i = 0; i < 40; i++) a = stepConfirm(a, 1 / 60, false);
    expect(a.ring).toBe(1);
  });

  it("ticks, links a block, and lets the tick go after its hold", () => {
    let c = confirmed(startConfirm(idle));
    expect(c).toMatchObject({ confirming: false, ok: 1, blocks: 1 });
    c = stepConfirm(c, 1, false);
    expect(c.ok).toBe(1);
    for (let i = 0; i < 20; i++) c = stepConfirm(c, 0.25, false);
    expect(c).toMatchObject({ ok: 0, ring: 0, blocks: 1 });
  });

  it("keeps the tick on a still stage (reduced motion shows the result at once, and it stays)", () => {
    let c = confirmed(idle);
    for (let i = 0; i < 20; i++) c = stepConfirm(c, 0.25, true);
    expect(c.ok).toBe(1);
  });

  it("spells the tick in four caps of the keys, popping one after another, all lit within half a second", () => {
    // On screen the keys are a diamond: a cap's x is column + row, its y row - column. A check: one step down and
    // right to its foot, then two up and right; never the orange key (column 0, row 2).
    const screen = CHECK.map(([c, r]) => [c + r, r - c]);
    expect(screen.map(([x]) => x)).toEqual([0, 1, 2, 3]);
    expect(screen.map(([, y]) => y)).toEqual([0, 1, 0, -1]);
    expect(CHECK).not.toContainEqual([0, 2]);
    expect(tickPops(0)).toEqual([0, 0, 0, 0]);
    const at = (t: number) => tickPops(t);
    // In order: each cap starts after the one before it.
    const start = CHECK.map((_, i) => Array.from({ length: 1000 }, (_, k) => k / 1000).find((t) => at(t)[i] > 0.01)!);
    for (let i = 1; i < start.length; i++) expect(start[i]).toBeGreaterThan(start[i - 1]);
    // They snap a little past full, then sit at full.
    expect(Math.max(...Array.from({ length: 500 }, (_, k) => at(k / 1000)[0]))).toBeGreaterThan(1);
    expect(at(0.5)).toEqual([1, 1, 1, 1]);
  });

  it("grows the chain by scroll and by confirmations, up to ten blocks", () => {
    expect(chainLength(1, 0, 0)).toBeCloseTo(1, 2);
    expect(chainLength(1, 1, 0)).toBeCloseTo(7, 5);
    expect(chainLength(1, 1, 2)).toBeCloseTo(9, 5);
    expect(chainLength(1, 1, 9)).toBe(10);
    expect(chainLength(0, 1, 3)).toBe(0);
  });
});
