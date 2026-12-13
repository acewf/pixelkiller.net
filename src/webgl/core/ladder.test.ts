import { describe, expect, it } from "vitest";
import { createLadder, decide, LADDER_FRAMES, type LadderSample } from "./ladder";

const run = (n: number, make: (i: number) => LadderSample) => Array.from({ length: n }, (_, i) => make(i));

describe("quality ladder decision", () => {
  it("holds at a steady 30 Hz cadence with cheap draws", () => {
    expect(decide(run(30, () => ({ interval: 0.0333, cpu: 2, gpu: null })))).toBe("hold");
    expect(decide(run(30, () => ({ interval: 0.0333, cpu: 2, gpu: 1 })))).toBe("hold");
  });

  it("holds at 60 Hz", () => {
    expect(decide(run(30, () => ({ interval: 0.0167, cpu: 1, gpu: null })))).toBe("hold");
  });

  it("steps down for 90 ms intervals with a heavy draw", () => {
    expect(decide(run(30, () => ({ interval: 0.09, cpu: 30, gpu: null })))).toBe("down");
  });

  it("steps down for an unsteady slow cadence even when the draws look cheap", () => {
    expect(decide(run(30, (i) => ({ interval: i % 2 ? 0.07 : 0.11, cpu: 2, gpu: null })))).toBe("down");
  });

  it("steps down when the GPU is the cost, whatever the cadence", () => {
    expect(decide(run(30, () => ({ interval: 0.0167, cpu: 3, gpu: 18 })))).toBe("down");
    expect(decide(run(30, () => ({ interval: 0.0333, cpu: 3, gpu: 2 })))).toBe("hold");
  });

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
});
