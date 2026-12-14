import { describe, expect, it } from "vitest";
import { career } from "../../content/career";
import { createCameraRig, MOBILE_WIDTH, projectToNdc, rayFloor, rayThrough } from "./camera";
import { buildCells, cellCentre, pickCell, PITCH, Tween } from "./cells";
import { FLOOR } from "./handoff";

describe("buildCells", () => {
  const cells = buildCells(career);

  it("makes 27 cells, one per slot, indexed y*9 + z*3 + x", () => {
    expect(cells).toHaveLength(27);
    for (const c of cells) expect(c.index).toBe(c.y * 9 + c.z * 3 + c.x);
  });

  it("fills exactly the project cells, reserves the centre, leaves the rest hollow", () => {
    expect(cells.filter((c) => c.solid)).toHaveLength(career.projects.length);
    for (const p of career.projects) {
      const c = cells.find((x) => x.cell.join(",") === p.cell.join(","))!;
      expect(c.solid).toBe(true);
      expect(c.slug).toBe(p.slug);
    }
    const centre = cells.filter((c) => c.reserved);
    expect(centre.map((c) => c.cell.join(","))).toEqual(["1,1,1"]);
    expect(centre[0].solid).toBe(false);
    expect(cells.filter((c) => !c.solid && !c.reserved)).toHaveLength(27 - career.projects.length - 1);
  });

  it("lights the newest project's cell", () => {
    const accent = cells.filter((c) => c.accent);
    expect(accent).toHaveLength(1);
    expect(accent[0].slug).toBe(career.projects[0].slug);
  });

  it("pops a cell outward from the cube's centre", () => {
    const corner = cells.find((c) => c.cell.join(",") === "2,2,2")!;
    const resting = cellCentre(corner, 0, 0);
    const popped = cellCentre(corner, 0, 1);
    expect(resting).toEqual([PITCH, PITCH, PITCH]);
    expect(Math.hypot(...popped.map((v, i) => v - resting[i]))).toBeCloseTo(0.15 * PITCH, 6);
    expect(cellCentre(corner, 0.09, 0)[1]).toBeCloseTo(PITCH + 0.09, 6);
  });
});

describe("camera framing", () => {
  it("stands the cube over the era stage's plan: the plan's centre at 71% / 53% on desktop and 50% / 28% below 900 px", () => {
    const rig = createCameraRig();
    rig.step(0, false);
    const desktop = rig.update(1440 / 900, 1440, 0);
    const [dx, dy] = projectToNdc(desktop, [0, FLOOR, 0]);
    expect((dx + 1) / 2).toBeCloseTo(0.71, 2);
    expect((1 - dy) / 2).toBeCloseTo(0.53, 2);
    const mobile = rig.update(390 / 844, MOBILE_WIDTH - 330, 0);
    const [mx, my] = projectToNdc(mobile, [0, FLOOR, 0]);
    expect((mx + 1) / 2).toBeCloseTo(0.5, 2);
    expect((1 - my) / 2).toBeCloseTo(0.28, 2);
    // From the side, as the eras are seen: the orange corner (x -1, z +1) is the nearer of the cube's two front columns.
    const [ox] = projectToNdc(desktop, [-PITCH, FLOOR, PITCH]);
    const [bx] = projectToNdc(desktop, [PITCH, FLOOR, -PITCH]);
    expect(ox).toBeLessThan(bx);
  });

  it("makes the cube 30 to 40% of the viewport height on desktop and 35 to 50% of the width on mobile", () => {
    const rig = createCameraRig();
    const extent = (cam: ReturnType<typeof rig.update>) => {
      const half = PITCH + 0.5;
      const xs: number[] = [];
      const ys: number[] = [];
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
        const [x, y] = projectToNdc(cam, [sx * half, sy * half, sz * half]);
        xs.push(x);
        ys.push(y);
      }
      return { w: (Math.max(...xs) - Math.min(...xs)) / 2, h: (Math.max(...ys) - Math.min(...ys)) / 2 };
    };
    // The 3x3x3 mass is 3 * PITCH wide; its outline is a little tighter than the bounding box of the corners.
    const desktop = extent(rig.update(1440 / 900, 1440, 0));
    expect(desktop.h).toBeGreaterThan(0.3);
    expect(desktop.h).toBeLessThan(0.4);
    const mobile = extent(rig.update(390 / 844, 390, 0));
    expect(mobile.w).toBeGreaterThan(0.35);
    expect(mobile.w).toBeLessThan(0.5);
  });

  it("springs the pointer into at most 8 degrees of yaw and of pitch", () => {
    const rig = createCameraRig();
    rig.setPointer(1, 1, true);
    let peak = 0;
    for (let i = 0; i < 600; i++) {
      rig.step(1 / 60, false);
      peak = Math.max(peak, rig.offsets.yaw);
    }
    expect(peak).toBeGreaterThan((8 * Math.PI) / 180); // a spring: it overshoots a little
    expect(rig.offsets.yaw).toBeCloseTo((8 * Math.PI) / 180, 3);
    expect(rig.offsets.pitch).toBeCloseTo((8 * Math.PI) / 180, 3);
    rig.setPointer(5, -5, true);
    for (let i = 0; i < 600; i++) rig.step(1 / 60, false);
    expect(rig.offsets.pitch).toBeCloseTo(-(8 * Math.PI) / 180, 3);
  });

  it("is a still frame under reduced motion", () => {
    const rig = createCameraRig();
    rig.setPointer(1, 1, true);
    rig.step(1, true);
    expect(rig.offsets).toEqual({ yaw: 0, pitch: 0 });
  });

  it("orbits while dragged and springs back to rest", () => {
    const rig = createCameraRig();
    rig.dragStart();
    rig.dragBy(100, 0);
    rig.step(1 / 60, false);
    expect(rig.offsets.yaw).toBeGreaterThan(0.3);
    rig.dragEnd();
    for (let i = 0; i < 300; i++) rig.step(1 / 60, false);
    expect(Math.abs(rig.offsets.yaw)).toBeLessThan(1e-3);
  });

  it("holds the cube's plan in place as the hero scrolls to the hand-off, and lets go of the back-off, the lift and the pointer", () => {
    const rig = createCameraRig();
    rig.setPointer(1, 1, true);
    for (let i = 0; i < 120; i++) rig.step(1 / 60, false);
    // A corner of the plan: the camera turns about the plan's centre, which stays on the anchor.
    const at = (s: number, fit = 1, lift = 0) => projectToNdc(rig.update(1440 / 900, 1440, s, false, fit, lift), [-1.5 * PITCH, FLOOR, 1.5 * PITCH]);
    // Turned by the pointer at rest; at the hand-off, the same picture whatever the pointer, the back-off and the lift.
    expect(at(0)[0]).not.toBeCloseTo(at(1)[0], 3);
    expect(at(1, 1.3, 0.1)[0]).toBeCloseTo(at(1)[0], 6);
    expect(at(1, 1.3, 0.1)[1]).toBeCloseTo(at(1)[1], 6);
    rig.setPointer(0, 0, false);
    for (let i = 0; i < 600; i++) rig.step(1 / 60, false);
    for (const s of [0, 0.5, 1]) expect(at(s)[1]).toBeCloseTo(at(0)[1], 6);
  });
});

describe("picking", () => {
  const cells = buildCells(career);
  const rig = createCameraRig();
  const cam = rig.update(1440 / 900, 1440, 0);
  const centres = cells.map((c) => cellCentre(c, 0, 0));

  it("picks exactly the cell under the pointer on every visible top face", () => {
    // Nothing sits above the top layer, so a point just inside the middle of a top face is under no other cell.
    const tops = cells.filter((c) => c.solid && c.y === 2);
    expect(tops.length).toBeGreaterThan(3);
    for (const c of tops) {
      const centre = centres[c.index];
      const [x, y] = projectToNdc(cam, [centre[0], centre[1] + 0.49, centre[2]]);
      expect(pickCell(cells, centres, rayThrough(cam, x, y))).toBe(c.index);
    }
  });

  it("picks nothing in empty space and never the reserved centre", () => {
    expect(pickCell(cells, centres, rayThrough(cam, -0.95, -0.95))).toBeNull();
    for (let i = 0; i < 400; i++) {
      const hit = pickCell(cells, centres, rayThrough(cam, Math.random() * 2 - 1, Math.random() * 2 - 1));
      if (hit !== null) expect(cells[hit].reserved).toBe(false);
    }
  });

  it("prefers a solid cell to a hollow one in front of it", () => {
    const solid = cells.find((c) => c.solid)!;
    const hollow = cells.find((c) => !c.solid && !c.reserved)!;
    // A ray along the line through both: put the hollow cell's centre between the camera and the solid one.
    const ray = { origin: [0, 0, 10] as [number, number, number], dir: [0, 0, -1] as [number, number, number] };
    const fake = cells.map(() => [100, 100, 100] as [number, number, number]);
    fake[solid.index] = [0, 0, 0];
    fake[hollow.index] = [0, 0, 4];
    expect(pickCell(cells, fake, ray)).toBe(solid.index);
  });

  it("finds where the pointer's ray lands on the floor", () => {
    const hit = rayFloor(rayThrough(cam, 0, -0.8), -3);
    expect(hit).not.toBeNull();
    expect(rayFloor({ origin: [0, 0, 0], dir: [0, 1, 0] }, -3)).toBeNull();
  });
});

describe("Tween", () => {
  it("rises over dur-2 with a snap overshoot and falls over dur-3", () => {
    const t = new Tween();
    t.setTarget(1, 0);
    expect(t.step(0)).toBe(0);
    const peak = Math.max(...Array.from({ length: 19 }, (_, i) => t.step(0.18 * ((i + 1) / 19))));
    expect(peak).toBeGreaterThan(1);
    expect(t.step(0.18)).toBeCloseTo(1, 5);
    t.setTarget(0, 1);
    expect(t.step(1.02)).toBeGreaterThan(0.5); // 20 ms into a 320 ms fall
    expect(t.step(1.32)).toBeCloseTo(0, 5);
    expect(t.settled).toBe(true);
  });

  it("starts from where it is when retargeted", () => {
    const t = new Tween();
    t.setTarget(1, 0);
    const mid = t.step(0.05);
    t.setTarget(0, 0.05);
    expect(t.step(0.05)).toBeCloseTo(mid, 6);
  });
});
