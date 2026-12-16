import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetModules();
});

describe("frameScrollY", () => {
  it("shares a reading within a frame, and reads afresh after a scroll or once the frame is past", async () => {
    const listeners: Record<string, () => void> = {};
    const win = { scrollY: 100, addEventListener: (type: string, fn: () => void) => void (listeners[type] = fn) };
    let frame = 1000;
    let wall = 0;
    vi.stubGlobal("window", win);
    vi.stubGlobal("document", { timeline: { get currentTime() { return frame; } } });
    vi.spyOn(performance, "now").mockImplementation(() => wall);
    const { frameScrollY } = await import("./frame");

    expect(frameScrollY()).toBe(100);
    win.scrollY = 300;
    // The same frame: every reader shares the first reading.
    expect(frameScrollY()).toBe(100);
    // A scroll: read afresh.
    listeners.scroll();
    expect(frameScrollY()).toBe(300);
    // The timeline stands still between frames, but a call from a timer or a promise after a jump is no longer in it.
    win.scrollY = 500;
    wall = 50;
    expect(frameScrollY()).toBe(500);
    // The next frame.
    win.scrollY = 700;
    frame = 1016;
    wall = 51;
    expect(frameScrollY()).toBe(700);
  });
});
