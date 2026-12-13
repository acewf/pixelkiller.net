import { describe, expect, it } from "vitest";
import { voxelShaders } from "../renderers/pixelKill";
import { texturedKit } from "../renderers/pixelKillTextured";
import { ASSEMBLE_FLOOR, assembleMs, ditherShare, mipLevel } from "./htmlStage";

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

describe("assembleMs", () => {
  it("is what is left of the time given", () => {
    expect(assembleMs(550, 100)).toBe(450);
  });
  it("holds a floor when the snapshot ate the time", () => {
    expect(assembleMs(550, 500)).toBe(ASSEMBLE_FLOOR);
    expect(assembleMs(550, 900)).toBe(ASSEMBLE_FLOOR);
  });
  it("never plays longer than it was given", () => {
    expect(assembleMs(100, 90)).toBe(100); // the floor is capped by the time given
    expect(assembleMs(100, 0)).toBe(100);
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
