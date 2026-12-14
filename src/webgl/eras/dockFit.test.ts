import { describe, expect, it } from "vitest";
import type { GlbPart } from "../assets/glb";
import { dockView, makeCamera, project, type Pose } from "./camera";
import { DOCK_FILL, dockFit } from "./meshes";

/** A box of a model's part, as the glb reader gives it (world units). */
const box = (name: string, [x0, y0, z0]: number[], [x1, y1, z1]: number[]): GlbPart => ({
  name,
  pivot: [0, 0, 0],
  primitives: [
    {
      positions: new Float32Array([x0, y0, z0, x1, y1, z1, x0, y1, z1, x1, y0, z0]),
      normals: new Float32Array(12),
      indices: new Uint16Array([0, 1, 2]),
      color: [1, 1, 1],
    },
  ],
});

/** The screen box of a world box in a view (px). */
function onScreen(pose: Pose, view: ReturnType<typeof dockView>, a: number[], b: number[]) {
  const cam = makeCamera(pose, view);
  const pts = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => project(cam, view, c & 1 ? b[0] : a[0], c & 2 ? b[1] : a[1], c & 4 ? b[2] : a[2]));
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

describe("dockFit", () => {
  const pose: Pose = { yaw: -30, pitch: 30, zoom: 1, tz: 0 };
  for (const [w, h] of [[569, 540], [390, 388], [700, 420]]) {
    for (const [name, a, b] of [
      ["small and low", [-0.4, 0, -0.4], [0.4, 0.3, 0.4]],
      ["tall and off centre", [0.2, 0, -0.5], [1.4, 3.2, 0.9]],
      ["wide", [-2.5, 0, -1.5], [2.5, 0.5, 1.5]],
    ] as const) {
      it(`centres a ${name} model in a ${w}x${h} dock and fills ${DOCK_FILL * 100}% of it`, () => {
        const view = dockFit([box("body", [...a], [...b]), box("elsewhere", [9, 9, 9], [10, 10, 10])], ["body"], pose, dockView(w, h));
        const s = onScreen(pose, view, [...a], [...b]);
        expect((s.x0 + s.x1) / 2).toBeCloseTo(w / 2, 0);
        expect((s.y0 + s.y1) / 2).toBeCloseTo(h / 2, 0);
        const fill = Math.max((s.x1 - s.x0) / w, (s.y1 - s.y0) / h);
        expect(fill).toBeGreaterThan(DOCK_FILL - 0.02);
        expect(fill).toBeLessThan(DOCK_FILL + 0.02);
        expect(s.x0).toBeGreaterThan(0);
        expect(s.y0).toBeGreaterThan(0);
        expect(s.x1).toBeLessThan(w);
        expect(s.y1).toBeLessThan(h);
      });
    }
  }
});
