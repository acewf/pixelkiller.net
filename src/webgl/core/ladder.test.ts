import { describe, expect, it } from "vitest";
import { createLadder, decide, LADDER_FRAMES, steadyCadence, type LadderSample } from "./ladder";

const run = (n: number, make: (i: number) => LadderSample) => Array.from({ length: n }, (_, i) => make(i));
const feed = (ladder: ReturnType<typeof createLadder>, make: (i: number) => LadderSample, canStepDown = true) => {
  let last: ReturnType<typeof ladder.push> = "hold";
  for (let i = 0; i < LADDER_FRAMES; i++) last = ladder.push(make(i), canStepDown);
  return last;
};

describe("quality ladder decision", () => {
  it("holds at 60 Hz", () => {
    expect(decide(run(30, () => ({ interval: 0.0167, cpu: 1, gpu: null })))).toBe("hold");
  });

  it("holds at a steady 30 Hz cadence when the GPU time says the frames are cheap", () => {
    expect(decide(run(30, () => ({ interval: 0.0333, cpu: 2, gpu: 1 })))).toBe("hold");
  });

  it("asks for a trial at a steady 30 Hz cadence with cheap draws and no GPU timer", () => {
    expect(decide(run(30, () => ({ interval: 0.0333, cpu: 2, gpu: null })))).toBe("trial");
  });

  it("steps down for 90 ms intervals with a heavy draw", () => {
    expect(decide(run(30, () => ({ interval: 0.09, cpu: 30, gpu: null })))).toBe("down");
  });

  it("asks for a trial for an unsteady slow cadence when the draws look cheap: the cadence does not say why", () => {
    expect(decide(run(30, (i) => ({ interval: i % 2 ? 0.07 : 0.11, cpu: 2, gpu: null })))).toBe("trial");
  });

  it("steps down when the GPU is the cost, whatever the cadence", () => {
    expect(decide(run(30, () => ({ interval: 0.0167, cpu: 3, gpu: 18 })))).toBe("down");
    expect(decide(run(30, () => ({ interval: 0.0333, cpu: 3, gpu: 2 })))).toBe("hold");
  });
});

describe("cadence by coefficient of variation", () => {
  it("counts 60, 48, 40 and 30 Hz as steady, whatever the multiple of vsync", () => {
    for (const ms of [16.7, 20.8, 25, 33.3]) {
      const jittered = Array.from({ length: 30 }, (_, i) => ms * (1 + (i % 2 ? 0.04 : -0.04)));
      expect(steadyCadence(jittered)).toBe(true);
    }
  });

  it("does not count a stuttering cadence as steady", () => {
    const stutter = Array.from({ length: 30 }, (_, i) => (i % 3 === 0 ? 60 : 17));
    expect(steadyCadence(stutter)).toBe(false);
  });

  it("holds at 60 Hz through a few hitches", () => {
    const two = (i: number) => ({ interval: i === 7 || i === 19 ? 0.1 : 0.0167, cpu: 2, gpu: null });
    const three = (i: number) => ({ interval: i === 4 || i === 14 || i === 24 ? 0.05 : 0.0167, cpu: 2, gpu: null });
    expect(decide(run(30, two))).toBe("hold");
    expect(decide(run(30, three))).toBe("hold");
    const ladder = createLadder();
    expect(feed(ladder, two)).toBe("hold");
    expect(feed(ladder, three)).toBe("hold");
  });

  it("asks for a trial for heavy jank the median would hide", () => {
    const jank = (share: number, ms: number) => (i: number) => ({ interval: (i % 10) / 10 < share ? ms / 1000 : 0.0167, cpu: 2, gpu: null });
    expect(decide(run(30, jank(0.4, 33.3)))).toBe("trial");
    expect(decide(run(30, jank(0.45, 50)))).toBe("trial");
    expect(decide(run(30, jank(0.3, 33.3)))).toBe("trial");
  });

  it("still asks for a trial for a genuinely slow, unsteady device", () => {
    expect(decide(run(30, (i) => ({ interval: i % 2 ? 0.05 : 0.09, cpu: 2, gpu: null })))).toBe("trial");
  });

  it("holds at a steady 48 Hz with cheap draws: no trial, no step", () => {
    expect(decide(run(30, (i) => ({ interval: 0.0208 * (i % 2 ? 1.03 : 0.97), cpu: 2, gpu: null })))).toBe("hold");
  });

  it("asks for a trial at a steady 40 Hz with no timer", () => {
    expect(decide(run(30, () => ({ interval: 0.025 * 1.02, cpu: 2, gpu: null })))).toBe("trial");
  });
});

describe("late-frame share", () => {
  // Spreads lateCount late frames evenly over the 30-frame window.
  const spread = (lateCount: number, lateMs: number, ms = 16.7) => (i: number) => ({
    interval: Math.floor(((i + 1) * lateCount) / 30) > Math.floor((i * lateCount) / 30) ? lateMs / 1000 : ms / 1000,
    cpu: 2,
    gpu: null,
  });

  it("asks for a trial at 85% 16.7 ms and 15% 33 ms, where the median says hold", () => {
    expect(decide(run(30, spread(5, 33)))).toBe("trial");
    expect(decide(run(30, spread(5, 50)))).toBe("trial");
  });

  it("holds at 93% 16.7 ms and 7% 33 ms", () => {
    expect(decide(run(30, spread(2, 33)))).toBe("hold");
  });

  it("does not false-trigger on a steady 120 Hz display, or its occasional 16.7 ms frame", () => {
    expect(decide(run(30, () => ({ interval: 0.0083, cpu: 2, gpu: null })))).toBe("hold");
    expect(decide(run(30, spread(6, 16.7, 8.3)))).toBe("hold");
  });

  it("does not start a late-share trial from one bad window followed by a calm one", () => {
    const ladder = createLadder();
    expect(feed(ladder, spread(5, 33))).toBe("hold");
    expect(feed(ladder, spread(0, 33))).toBe("hold");
    // The streak is broken: another single bad window still only arms it.
    expect(feed(ladder, spread(5, 33))).toBe("hold");
    expect(ladder.trialing).toBe(false);
  });

  it("starts a late-share trial on the second bad window in a row", () => {
    const ladder = createLadder();
    expect(feed(ladder, spread(5, 33))).toBe("hold");
    expect(feed(ladder, spread(5, 33))).toBe("down");
    expect(ladder.trialing).toBe(true);
  });

  it("a pause between the two bad windows breaks the streak", () => {
    const ladder = createLadder();
    expect(feed(ladder, spread(5, 33))).toBe("hold");
    ladder.push({ interval: 1.5, cpu: 2, gpu: null });
    expect(feed(ladder, spread(5, 33))).toBe("hold");
  });

  it("reverts a late-share trial whose late share does not improve", () => {
    const ladder = createLadder();
    feed(ladder, spread(5, 33));
    expect(feed(ladder, spread(5, 33))).toBe("down");
    expect(feed(ladder, spread(5, 33))).toBe("up");
    expect(feed(ladder, spread(5, 33))).toBe("hold");
  });

  it("reverts a late-share trial whose late share falls by less than a third", () => {
    const ladder = createLadder();
    feed(ladder, spread(6, 33));
    expect(feed(ladder, spread(6, 33))).toBe("down");
    expect(feed(ladder, spread(5, 33))).toBe("up");
  });

  it("keeps a late-share trial whose late share drops, though the median is unchanged", () => {
    const ladder = createLadder();
    feed(ladder, spread(5, 33));
    expect(feed(ladder, spread(5, 33))).toBe("down");
    expect(feed(ladder, spread(1, 33))).toBe("hold");
    expect(ladder.trialing).toBe(false);
  });

  it("reverts a late-share trial that falls by a third but is still above the trigger", () => {
    const ladder = createLadder();
    feed(ladder, spread(6, 33));
    expect(feed(ladder, spread(6, 33))).toBe("down");
    expect(feed(ladder, spread(4, 33))).toBe("up");
  });

  it("takes at most one kept late-share step per ladder", () => {
    const ladder = createLadder();
    feed(ladder, spread(5, 33));
    expect(feed(ladder, spread(5, 33))).toBe("down");
    expect(feed(ladder, spread(0, 33))).toBe("hold");
    expect(feed(ladder, spread(5, 33))).toBe("hold");
    expect(feed(ladder, spread(5, 33))).toBe("hold");
    expect(ladder.trialing).toBe(false);
  });

  it("a reverted late-share trial does not block a slow-cadence trial", () => {
    const ladder = createLadder();
    feed(ladder, spread(5, 33));
    expect(feed(ladder, spread(5, 33))).toBe("down");
    expect(feed(ladder, spread(5, 33))).toBe("up");
    // Late frames start no second trial...
    expect(feed(ladder, spread(5, 33))).toBe("hold");
    expect(feed(ladder, spread(5, 33))).toBe("hold");
    // ...but a steady slow cadence still earns its own.
    expect(feed(ladder, () => ({ interval: 0.0333, cpu: 2, gpu: null }))).toBe("down");
    expect(ladder.trialing).toBe(true);
  });

  it("a kept late-share step does not block a slow-cadence trial", () => {
    const ladder = createLadder();
    feed(ladder, spread(5, 33));
    feed(ladder, spread(5, 33));
    feed(ladder, spread(0, 33));
    expect(feed(ladder, () => ({ interval: 0.0333, cpu: 2, gpu: null }))).toBe("down");
  });
});

describe("ladder", () => {
  it("clamps one long stall instead of resetting the window", () => {
    const ladder = createLadder();
    const verdicts: string[] = [];
    for (let i = 0; i < LADDER_FRAMES; i++) {
      verdicts.push(ladder.push({ interval: i === 5 ? 0.2 : 0.09, cpu: 25, gpu: null }));
    }
    expect(verdicts.at(-1)).toBe("down");
  });

  it("starts over after a pause", () => {
    const ladder = createLadder();
    for (let i = 0; i < LADDER_FRAMES - 1; i++) ladder.push({ interval: 0.09, cpu: 30, gpu: null });
    expect(ladder.push({ interval: 1.5, cpu: 30, gpu: null })).toBe("hold");
    expect(ladder.push({ interval: 0.09, cpu: 30, gpu: null })).toBe("hold");
  });

  it("keeps a trial step-down when the cadence improves", () => {
    const ladder = createLadder();
    expect(feed(ladder, () => ({ interval: 0.0333, cpu: 2, gpu: null }))).toBe("down");
    expect(ladder.trialing).toBe(true);
    expect(feed(ladder, () => ({ interval: 0.0167, cpu: 2, gpu: null }))).toBe("hold");
    expect(ladder.trialing).toBe(false);
  });

  it("puts the level back when the trial did not help, and does not try again", () => {
    const ladder = createLadder();
    expect(feed(ladder, () => ({ interval: 0.0333, cpu: 2, gpu: null }))).toBe("down");
    expect(feed(ladder, () => ({ interval: 0.0333, cpu: 2, gpu: null }))).toBe("up");
    expect(ladder.trialing).toBe(false);
    expect(feed(ladder, () => ({ interval: 0.0333, cpu: 2, gpu: null }))).toBe("hold");
  });

  it("puts the level back at a steady 40 Hz, where no frame is late, and does not try again", () => {
    // 25 ms is not a late frame (> 25 ms), so the late share is 0 before and after: only the median can judge the trial.
    const steady40 = () => ({ interval: 0.025, cpu: 2, gpu: null });
    const ladder = createLadder();
    expect(feed(ladder, steady40)).toBe("down");
    expect(feed(ladder, steady40)).toBe("up");
    for (let i = 0; i < 4; i++) expect(feed(ladder, steady40)).toBe("hold");
    expect(ladder.trialing).toBe(false);
  });

  it("puts the level back when a slow-cadence trial halves the late share but not the median", () => {
    // 30 Hz with 40% of the frames at 16.7 ms after the step: the median stays 33 ms, the late share falls 1 -> 0.6.
    const ladder = createLadder();
    expect(feed(ladder, () => ({ interval: 0.0333, cpu: 2, gpu: null }))).toBe("down");
    expect(feed(ladder, (i) => ({ interval: i % 5 < 2 ? 0.0167 : 0.0333, cpu: 2, gpu: null }))).toBe("up");
  });

  it("does not start a trial at the lowest level", () => {
    const ladder = createLadder();
    expect(feed(ladder, () => ({ interval: 0.0333, cpu: 2, gpu: null }), false)).toBe("hold");
    expect(ladder.trialing).toBe(false);
  });

  it("keeps a pending trial across a reset, so the next window judges it", () => {
    const ladder = createLadder();
    expect(feed(ladder, () => ({ interval: 0.0333, cpu: 2, gpu: null }))).toBe("down");
    ladder.reset();
    expect(ladder.trialing).toBe(true);
    expect(feed(ladder, () => ({ interval: 0.0333, cpu: 2, gpu: null }))).toBe("up");
    // Park, resume, park again: a capped device settles back and stays there.
    ladder.reset();
    expect(feed(ladder, () => ({ interval: 0.0333, cpu: 2, gpu: null }))).toBe("hold");
  });
});

describe("heavy jank is a trial", () => {
  const jank = (share: number, ms = 33.3, moved = false) => (i: number): LadderSample => ({ interval: (i % 10) / 10 < share ? ms / 1000 : 0.0167, cpu: 2, gpu: null, moved });

  it("steps down on the second bad window, and puts the level back when the late frames stay", () => {
    const ladder = createLadder();
    expect(feed(ladder, jank(0.4))).toBe("hold");
    expect(feed(ladder, jank(0.4))).toBe("down");
    expect(ladder.trialing).toBe(true);
    expect(feed(ladder, jank(0.4))).toBe("up");
    // Put back: the jank was not the resolution's, so it earns no second step.
    expect(feed(ladder, jank(0.4))).toBe("hold");
    expect(feed(ladder, jank(0.4))).toBe("hold");
  });

  it("puts the level back when the late frames fall by less than a third", () => {
    const ladder = createLadder();
    expect(feed(ladder, jank(0.4))).toBe("hold");
    expect(feed(ladder, jank(0.4))).toBe("down");
    expect(feed(ladder, jank(0.3))).toBe("up");
  });

  it("keeps the step when a third of the late frames are gone, and may then try the next", () => {
    const ladder = createLadder();
    expect(feed(ladder, jank(0.7))).toBe("hold");
    expect(feed(ladder, jank(0.7))).toBe("down");
    // Kept (0.7 to 0.4), and still heavy: the next level is tried once a second window says so too.
    expect(feed(ladder, jank(0.4))).toBe("hold");
    expect(ladder.trialing).toBe(false);
    expect(feed(ladder, jank(0.4))).toBe("down");
    expect(feed(ladder, jank(0.4))).toBe("up");
  });

  it("keeps the step on a slow device whose frames all stay late but come a fifth sooner", () => {
    const ladder = createLadder();
    expect(feed(ladder, (i) => ({ interval: i % 2 ? 0.05 : 0.09, cpu: 2, gpu: null }))).toBe("hold");
    expect(feed(ladder, (i) => ({ interval: i % 2 ? 0.05 : 0.09, cpu: 2, gpu: null }))).toBe("down");
    expect(feed(ladder, (i) => ({ interval: i % 2 ? 0.034 : 0.05, cpu: 2, gpu: null }), false)).toBe("hold");
    expect(ladder.trialing).toBe(false);
  });

  it("does not ratchet down on a variable-refresh cadence with no late frame: one trial, put back, no second", () => {
    // 17 and 24 ms in turn: unsteady, 20.5 ms on average, and not one frame late, so there are no late frames to lose.
    const vrr = (i: number): LadderSample => ({ interval: i % 2 ? 0.017 : 0.024, cpu: 2, gpu: null });
    const ladder = createLadder();
    expect(feed(ladder, vrr)).toBe("hold");
    expect(feed(ladder, vrr)).toBe("down");
    expect(feed(ladder, vrr)).toBe("up");
    for (let n = 0; n < 4; n++) expect(feed(ladder, vrr)).toBe("hold");
    expect(ladder.trialing).toBe(false);
  });

  it("does not start a heavy trial from one bad window followed by a calm one", () => {
    const ladder = createLadder();
    expect(feed(ladder, jank(0.4))).toBe("hold");
    expect(feed(ladder, jank(0))).toBe("hold");
    expect(feed(ladder, jank(0.4))).toBe("hold");
    expect(ladder.trialing).toBe(false);
  });
});

describe("scroll activity", () => {
  const jank = (share: number, moved: boolean) => (i: number): LadderSample => ({ interval: (i % 10) / 10 < share ? 0.0333 : 0.0167, cpu: 2, gpu: null, moved });

  it("does not step down on intervals alone while the page scrolls", () => {
    const ladder = createLadder();
    for (let n = 0; n < 6; n++) expect(feed(ladder, jank(0.4, true))).toBe("hold");
    expect(feed(ladder, () => ({ interval: 0.0333, cpu: 2, gpu: null, moved: true }))).toBe("hold");
    expect(ladder.trialing).toBe(false);
  });

  it("counts a window as scrolling only when the page moved in more than half its frames", () => {
    const ladder = createLadder();
    const half = (i: number) => ({ ...jank(0.4, false)(i), moved: i % 2 === 0 });
    expect(feed(ladder, half)).toBe("hold");
    expect(feed(ladder, half)).toBe("down");
  });

  it("still steps down while scrolling when the frames' cost says so", () => {
    expect(feed(createLadder(), () => ({ interval: 0.0167, cpu: 3, gpu: 18, moved: true }))).toBe("down");
    expect(feed(createLadder(), () => ({ interval: 0.0333, cpu: 20, gpu: null, moved: true }))).toBe("down");
  });

  it("does not judge a pending trial on a scrolling window", () => {
    const ladder = createLadder();
    expect(feed(ladder, jank(0.4, false))).toBe("hold");
    expect(feed(ladder, jank(0.4, false))).toBe("down");
    expect(feed(ladder, jank(0.4, true))).toBe("hold");
    expect(ladder.trialing).toBe(true);
    expect(feed(ladder, jank(0.4, false))).toBe("up");
  });

  it("a scrolling window breaks a late-share streak", () => {
    const ladder = createLadder();
    expect(feed(ladder, jank(0.15, false))).toBe("hold");
    expect(feed(ladder, jank(0.15, true))).toBe("hold");
    expect(feed(ladder, jank(0.15, false))).toBe("hold");
    expect(feed(ladder, jank(0.15, false))).toBe("down");
  });
});
