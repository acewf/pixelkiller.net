import { describe, expect, it } from "vitest";
import { chainLength, CONFIRM_SECONDS, confirmed, startConfirm, stepConfirm, type Confirm } from "./ledger";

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

  it("grows the chain by scroll and by confirmations, up to ten blocks", () => {
    expect(chainLength(1, 0, 0)).toBeCloseTo(1, 2);
    expect(chainLength(1, 1, 0)).toBeCloseTo(7, 5);
    expect(chainLength(1, 1, 2)).toBeCloseTo(9, 5);
    expect(chainLength(1, 1, 9)).toBe(10);
    expect(chainLength(0, 1, 3)).toBe(0);
  });
});
