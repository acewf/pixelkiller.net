import { describe, expect, it } from "vitest";
import { voxelShaders } from "../renderers/pixelKill";
import { texturedKit } from "../renderers/pixelKillTextured";
import { ASSEMBLE_FLOOR, assembleSpan, COVER_FLOOR, coverMs, END_GAP, ditherShare, HOLD_AT, HOLD_RATE, holdLag, MAX_HOLD, mipLevel, TITLE_HOLD, TITLE_SETTLE, titleHold } from "./htmlStage";

describe("mipLevel", () => {
  it("reads the level whose texel is one voxel cell", () => {
    expect(mipLevel(16, 1)).toBe(4);
    expect(mipLevel(12, 2)).toBeCloseTo(Math.log2(24), 6);
  });
  it("never goes below the base level", () => {
    expect(mipLevel(0.2, 1)).toBe(0);
    expect(mipLevel(0, 2)).toBe(0);
  });
});

describe("coverMs", () => {
  it("is what is left of the shatter's time once the snapshot is taken", () => {
    expect(coverMs(920, 120)).toBe(800);
  });
  it("holds a floor when the snapshot ate the time", () => {
    expect(coverMs(920, 900)).toBe(COVER_FLOOR);
  });
  it("never plays longer than it was given (the dither's 200 ms half is shorter than the floor)", () => {
    expect(coverMs(200, 30)).toBe(200);
    expect(coverMs(200, 0)).toBe(200);
  });
});

describe("assembleSpan", () => {
  it("starts when the snapshot is in and ends a little before input returns", () => {
    const span = assembleSpan(600, { deadline: 1500, duration: 900 });
    expect(span.start).toBe(600);
    expect(span.start + span.duration).toBe(1500 - END_GAP);
  });
  it("waits for the shatter to make room when the snapshot comes early", () => {
    const span = assembleSpan(300, { notBefore: 500, deadline: 1500, duration: 1200 });
    expect(span.start).toBe(500);
    expect(span.start + span.duration).toBe(1500 - END_GAP);
  });
  it("does not wait when the snapshot comes late", () => {
    expect(assembleSpan(700, { notBefore: 500, deadline: 1500, duration: 800 }).start).toBe(700);
  });
  it("holds a floor when the snapshot ate the time", () => {
    expect(assembleSpan(1400, { deadline: 1500, duration: 400 }).duration).toBe(ASSEMBLE_FLOOR);
  });
  it("the floor is never longer than the time it was given", () => {
    expect(assembleSpan(1400, { deadline: 1500, duration: 100 }).duration).toBe(100);
  });
  it("without a deadline plays the duration it was given", () => {
    const span = assembleSpan(100, { duration: 600 });
    expect(span.start + span.duration).toBe(700 - END_GAP);
  });
});

describe("ditherShare", () => {
  it("shows the whole page at the start of the cover and none at its end", () => {
    expect(ditherShare("cover", 0)).toBe(1);
    expect(ditherShare("cover", 1)).toBe(0);
  });
  it("shows none at the start of the uncover and the whole page at its end", () => {
    expect(ditherShare("uncover", 0)).toBe(0);
    expect(ditherShare("uncover", 1)).toBe(1);
  });
  it("meets in the middle", () => {
    expect(ditherShare("cover", 0.25) + ditherShare("uncover", 0.75)).toBeCloseTo(1.5, 6);
  });
});

describe("the voxel shaders", () => {
  it("carry no page sampling without the textured kit (the overlay tier's download)", () => {
    const flat = voxelShaders();
    expect(flat.vertex).not.toContain("textureLod");
    expect(flat.fragment).not.toContain("texture(");
  });
  it("sample the page once the kit is spliced in", () => {
    const textured = voxelShaders(texturedKit);
    expect(textured.vertex).toContain("textureLod(uTex");
    expect(textured.fragment).toContain("texture(uTex");
  });
  it("keep the same choreography either way", () => {
    for (const marker of ["uMode == 0", "uMode == 1", "uDir"]) {
      expect(voxelShaders().vertex).toContain(marker);
      expect(voxelShaders(texturedKit).vertex).toContain(marker);
    }
  });
});

describe("titleHold", () => {
  const D = 900;
  it("lands the title a hold and a settle before the assemble ends", () => {
    expect(titleHold(0, D)!.from).toBeCloseTo((D - TITLE_HOLD - TITLE_SETTLE) / D, 9);
  });
  it("shivers only during the hold, changing every other frame, and is still for the last frames", () => {
    const start = D - TITLE_HOLD - TITLE_SETTLE;
    expect(titleHold(start - 1, D)!.jitter).toBe(0);
    const a = titleHold(start + 1, D)!.jitter;
    const b = titleHold(start + 40, D)!.jitter;
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(0);
    expect(b).not.toBe(a);
    expect(titleHold(D - TITLE_SETTLE + 1, D)!.jitter).toBe(0);
    expect(titleHold(D, D)!.jitter).toBe(0);
  });
  it("does not hold in an assemble too short for it", () => {
    expect(titleHold(0, 300)).toBeNull();
  });
});

describe("holdLag", () => {
  it("runs the shatter's clock in full until it reaches the hold", () => {
    expect(holdLag(0, 16, HOLD_AT - 0.01)).toBe(0);
  });
  it("past the hold, slows it to HOLD_RATE for the time it waits for the new page", () => {
    expect(holdLag(0, 16, HOLD_AT + 0.01)).toBeCloseTo(16 * (1 - HOLD_RATE), 9);
    expect(holdLag(10, 16, 0.6)).toBeCloseTo(10 + 16 * (1 - HOLD_RATE), 9);
  });
  it("lets go once the new page shows (no time left to wait)", () => {
    expect(holdLag(120, 0, 0.5)).toBe(120);
    expect(holdLag(120, -40, 0.5)).toBe(120);
  });
  it("never holds longer than MAX_HOLD, so a slow route still ends on the ground", () => {
    let lag = 0;
    for (let i = 0; i < 200; i++) lag = holdLag(lag, 16, 0.5);
    expect(lag).toBe(MAX_HOLD);
  });
});
