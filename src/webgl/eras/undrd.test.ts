import { describe, expect, it } from "vitest";
import { makeCamera, viewFor } from "./camera";
import { BLOCK, heightAt, PASSES, stockAt, TOOL_R, toolAt } from "./undrd";

/** The Undrd camera at 1440 x 900 (its pose, as the module declares it). */
const cam = makeCamera({ yaw: -27, pitch: 49, zoom: 1, tz: 0 }, viewFor(1440, 900));

/** Whether the stock (cut to `cut`) hides the world point `p` from the camera: a march along the ray to it. */
function hidden(p: readonly [number, number, number], cut: number): boolean {
  const tool = toolAt(cut);
  const d = p.map((x, i) => x - cam.pos[i]);
  const len = Math.hypot(...d);
  for (let s = 0; s < len - TOOL_R * 1.5; s += 0.004) {
    const q = d.map((x, i) => cam.pos[i] + (x / len) * s);
    if (q[1] < BLOCK.h && q[1] < heightAt(q[0], q[2], cut, tool)) return true;
  }
  return false;
}

/** A point on the tool's surface, `y` up its axis, on the side the camera sees. */
function onTool(cut: number, y: number): [number, number, number] {
  const t = toolAt(cut);
  const h = Math.hypot(cam.pos[0] - t.x, cam.pos[2] - t.z);
  return [t.x + ((cam.pos[0] - t.x) / h) * TOOL_R * 0.98, y, t.z + ((cam.pos[2] - t.z) / h) * TOOL_R * 0.98];
}

describe("Undrd's cut", () => {
  it("removes the stock pass by pass: four rings from the outside in, then the four streets, behind the tool", () => {
    for (let k = 0; k < PASSES; k++) {
      const cut = (k + 0.5) / PASSES;
      const t = toolAt(cut);
      expect(t.pass).toBe(k);
      // The tool stands in its own pass, down on the pocket floor: the stock under it is gone.
      expect(stockAt(t.x, t.z).pass).toBe(k);
      expect(heightAt(t.x, t.z, cut)).toBe(0);
      // Behind it along the pass the stock is gone, ahead of it it still stands.
      const behind = toolAt(cut - 0.06 / PASSES);
      const ahead = toolAt(cut + 0.08 / PASSES);
      expect(heightAt(behind.x, behind.z, cut)).toBe(0);
      expect(heightAt(ahead.x, ahead.z, cut)).toBe(BLOCK.h);
      // Earlier passes are gone, later ones stand; the bosses and the rim are never cut.
      if (k > 0) expect(heightAt(toolAt((k - 0.5) / PASSES).x, toolAt((k - 0.5) / PASSES).z, cut)).toBe(0);
      if (k < PASSES - 1) expect(heightAt(toolAt((k + 1.5) / PASSES).x, toolAt((k + 1.5) / PASSES).z, cut)).toBe(BLOCK.h);
      expect(heightAt(0, 0, cut)).toBe(BLOCK.h);
      expect(heightAt(2.35, 0.3, cut)).toBe(BLOCK.h);
    }
    // Machined, only the bosses and the rim are left.
    for (const [x, z] of [[1.8, 0.2], [0.5, 1.0], [-1.0, -0.5], [-2.0, -2.0]]) expect(heightAt(x, z, 1)).toBe(0);
  });

  it("is depth-correct: down in the pocket the stock's walls hide the tool's foot, and nothing hides it above the stock", () => {
    let footHidden = 0;
    let samples = 0;
    for (let cut = 0.01; cut < 1; cut += 0.01) {
      samples++;
      // Above the stock's top the tool is never behind it.
      for (const y of [BLOCK.h + 0.02, 0.6, 1.2]) expect(hidden(onTool(cut, y), cut), `cut ${cut.toFixed(2)}, y ${y}`).toBe(false);
      if (hidden(onTool(cut, 0.04), cut)) footHidden++;
    }
    // Mostly the slot's near wall hides the end mill's tip: the tool is partly in front of, partly behind, the stock.
    expect(footHidden / samples).toBeGreaterThan(0.5);
  });
});
