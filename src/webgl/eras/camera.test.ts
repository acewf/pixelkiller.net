import { describe, expect, it } from "vitest";
import { BASE_POSE, lerpSlot, makeCamera, project, slotPixels, slotRect, slotView, SLOT_UNIT } from "./camera";

const box = (top: number, height = 420) => ({ left: 0, top, width: 390, height });

describe("a scene in its slot (below 900 px)", () => {
  it("frames the plan by the slot: its anchor on the slot's aim, its scale from the slot's shorter side", () => {
    const s = slotRect(box(96), "era", 844);
    expect(s.unit).toBe(390 * SLOT_UNIT.era);
    const view = slotView(390, 844, s);
    const o = project(makeCamera(BASE_POSE, view), view, 0, 0, 0);
    expect(o.x).toBeCloseTo(195, 6);
    expect(o.y).toBeCloseTo(96 + 420 * s.aim, 6);
  });

  it("moves every point of the object exactly as far as the slot scrolls", () => {
    const at = (top: number) => {
      const view = slotView(390, 844, slotRect(box(top), "era", 844));
      const cam = makeCamera({ ...BASE_POSE, yaw: -24, pitch: 40, ty: 0.6 }, view);
      return [[0, 0, 0], [1.5, 0, -1.5], [-1, 2, 1]].map(([x, y, z]) => project(cam, view, x, y, z));
    };
    const a = at(300);
    const b = at(180);
    a.forEach((p, i) => {
      expect(b[i].x).toBeCloseTo(p.x, 6);
      expect(b[i].y - p.y).toBeCloseTo(-120, 6);
    });
  });

  it("holds a slot wholly off the screen just past its edge, and leaves one partly on it where it is", () => {
    expect(slotRect(box(-500), "era", 844).top).toBe(-428);
    expect(slotRect(box(-400), "era", 844).top).toBe(-400);
    expect(slotRect(box(900), "era", 844).top).toBe(852);
    expect(slotRect(box(800), "era", 844).top).toBe(800);
  });

  it("moves a hand-over's anchor from the slot it leaves to the one it lands in", () => {
    const a = slotRect({ left: 47, top: 100, width: 296, height: 296 }, "cube", 844);
    const b = slotRect(box(500), "era", 844);
    expect(lerpSlot(a, b, 0)).toEqual(a);
    expect(lerpSlot(a, b, 1)).toEqual(b);
    expect(lerpSlot(a, b, 0.5).top).toBe(300);
  });

  it("scissors to the slot's box in device px, from the canvas's bottom", () => {
    expect(slotPixels(slotRect(box(96), "era", 844), 2.5, 2110)).toEqual([0, 2110 - (96 + 420) * 2.5, 975, 2110 - 96 * 2.5]);
  });
});
