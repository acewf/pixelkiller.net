import { describe, expect, it } from "vitest";
import { career } from "@/content/career";
import { buildCells } from "../scene/cells";
import { poseCamera, projectToNdc } from "../scene/camera";
import { FLOOR, HANDOFF, HERO_ZOOM, SETTLED, UNIT } from "../scene/handoff";
import { cellDelay, landAt, letGoAt, present } from "./build";
import { BASE_POSE, makeCamera, project, viewFor } from "./camera";
import { cellColours, planStrips } from "../scene/cellColours";
import { foldPieces } from "./fold";
import { foldMatterAt, inOneCell } from "./matter";
import { POOL } from "./voxels";

const cellOf = (p: readonly number[]) => `${Math.floor(p[0] + 0.5)},${Math.floor(p[2] + 0.5)}`;
const solid = buildCells(career).filter((c) => c.solid);

describe("the hero's fold", () => {
  for (const narrow of [false, true]) {
    for (const killed of [new Set<number>(), new Set(solid.slice(0, 3).map((c) => c.index))]) {
      const label = `${narrow ? "390" : "1440"}, ${killed.size} dead`;
      const { a, b, pairs } = foldPieces(narrow, killed);

      it(`lays every cell of the cube into its own column's square, every piece of the plan made once (${label})`, () => {
        expect(a).toHaveLength(26);
        expect(b).toHaveLength(POOL[narrow ? "narrow" : "wide"].plan);
        expect(pairs).toHaveLength(b.length);
        expect(new Set(pairs.map(([, j]) => j)).size).toBe(b.length);
        a.forEach((_, i) => expect(pairs.some(([k]) => k === i)).toBe(true));
        for (const [i, j] of pairs) expect(cellOf(a[i].p)).toBe(cellOf(b[j].p));
        for (const v of [...a, ...b]) expect(inOneCell(v)).toBe(true);
        expect(a.filter((v) => v.part === "wire")).toHaveLength(14 + killed.size);
      });

      it(`conserves matter at every step of the fold (the close reads it backwards) (${label})`, () => {
        for (let k = 0; k <= 600; k++) {
          const h = k / 600;
          const m = foldMatterAt(narrow, killed, h);
          expect(m.restA + m.flying + m.restB - m.splits + m.merges, `h ${h}`).toBe(a.length);
        }
        expect(foldMatterAt(narrow, killed, 0)).toMatchObject({ restA: 26, flying: 0, restB: 0 });
        expect(foldMatterAt(narrow, killed, 1)).toMatchObject({ restA: 0, flying: 0, restB: b.length });
      });

      it(`lands each column in the frame its square's tile appears, never both, never neither (${label})`, () => {
        for (const [i, j] of pairs) {
          const d = cellDelay(a[i].p[0], a[i].p[2]);
          for (let k = 0; k <= 400; k++) {
            const h = k / 400;
            const drawn = h < landAt(d);
            expect(drawn).toBe(!present(b[j].p[0], b[j].p[2], h, 0));
            if (h <= letGoAt(d)) expect(drawn).toBe(true);
          }
        }
      });
    }
  }
});

describe("the plan keeps the cube's colours", () => {
  it("cuts each square into its column's strips, as the fold lays them, each in its cell's era colour", () => {
    const { a, strips } = foldPieces(false);
    const plan = planStrips();
    const colours = cellColours();
    for (let s = 0; s < 9; s++) {
      const laid = strips.filter((_, i) => cellOf(a[i].p) === `${(s % 3) - 1},${Math.floor(s / 3) - 1}`).sort((p, q) => p.off - q.off);
      expect(laid.map((p) => colours[p.index])).toEqual(plan[s]);
    }
    expect(plan.flat().filter(Boolean)).toHaveLength(12);
  });
});

describe("one world for the cube and the eras", () => {
  for (const [w, h] of [[1440, 900], [1280, 720], [390, 844], [820, 1180]] as const) {
    it(`brings the cube's camera to the era stage's (standing back) exactly by the hand-off, ${w} x ${h}`, () => {
      const view = viewFor(w, h);
      const era = makeCamera({ ...BASE_POSE, zoom: HERO_ZOOM }, view);
      // Backed off, lifted and turned by the pointer at rest: none of it is left at the hand-off.
      const cube = poseCamera({ aspect: w / h, cssWidth: w, scroll: 1, fit: 1.3, lift: 0.12, yaw: 0.1, pitch: -0.05 });
      for (const p of [[0, 0, 0], [-1.5, 0, 1.5], [1.5, 0, -1.5], [1, 2.5, 1], [-1, 3.2, -1]] as const) {
        const e = project(era, view, p[0], p[1], p[2]);
        const [x, y] = projectToNdc(cube, [p[0] * UNIT, p[1] * UNIT + FLOOR, p[2] * UNIT]);
        expect((x + 1) / 2 * w).toBeCloseTo(e.x, 2);
        expect((1 - y) / 2 * h).toBeCloseTo(e.y, 2);
      }
    });
  }

  it("hands off before the plan is laid, and lays it while the hero is still on screen", () => {
    expect(HANDOFF).toBeGreaterThan(0);
    expect(SETTLED).toBeGreaterThan(HANDOFF);
    expect(SETTLED).toBeLessThan(0.9);
  });
});
