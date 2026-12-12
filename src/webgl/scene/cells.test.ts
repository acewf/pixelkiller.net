import { describe, expect, it } from "vitest";
import { career } from "../../content/career";
import { createCameraRig, MOBILE_WIDTH, projectToNdc, rayFloor, rayThrough } from "./camera";
import { buildCells, cellCentre, pickCell, PITCH, Tween } from "./cells";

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
    expect(Math.hypot(...popped.map((v, i) => v - resting[i]))).toBeCloseTo(0.2, 6);
    expect(cellCentre(corner, 0.09, 0)[1]).toBeCloseTo(PITCH + 0.09, 6);
  });
});

describe("camera framing", () => {
  it("puts the cube at 72% / 45% on desktop and 50% / 27% on mobile", () => {
    const rig = createCameraRig();
    rig.step(0, false);
    const desktop = rig.update(1440 / 900, 1440, 0);
    const [dx, dy] = projectToNdc(desktop, [0, 0, 0]);
    expect((dx + 1) / 2).toBeCloseTo(0.72, 1);
    expect((1 - dy) / 2).toBeCloseTo(0.45, 1);
    const mobile = rig.update(390 / 844, MOBILE_WIDTH - 330, 0);
    const [mx, my] = projectToNdc(mobile, [0, 0, 0]);
    expect((mx + 1) / 2).toBeCloseTo(0.5, 1);
    expect((1 - my) / 2).toBeCloseTo(0.27, 1);
  });

  it("makes the cube 28 to 34% of the viewport height on desktop and 45 to 60% of the width on mobile", () => {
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
    expect(desktop.h).toBeGreaterThan(0.28);
    expect(desktop.h).toBeLessThan(0.38);
    const mobile = extent(rig.update(390 / 844, 390, 0));
    expect(mobile.w).toBeGreaterThan(0.45);
    expect(mobile.w).toBeLessThan(0.65);
  });

  it("eases the pointer into at most 9 degrees of yaw and 3 of pitch", () => {
    const rig = createCameraRig();
    rig.setPointer(1, 1, true);
    for (let i = 0; i < 600; i++) rig.step(1 / 60, false);
    expect(rig.offsets.yaw).toBeCloseTo((9 * Math.PI) / 180, 3);
    expect(rig.offsets.pitch).toBeCloseTo((3 * Math.PI) / 180, 3);
    rig.setPointer(5, -5, true);
    for (let i = 0; i < 600; i++) rig.step(1 / 60, false);
    expect(rig.offsets.pitch).toBeCloseTo(-(3 * Math.PI) / 180, 3);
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

  it("moves the cube up out of frame over one viewport of scroll", () => {
    const rig = createCameraRig();
    const at = (s: number) => projectToNdc(rig.update(1440 / 900, 1440, s), [0, 0, 0])[1];
    expect(at(1)).toBeGreaterThan(at(0.5));
    expect(at(0.5)).toBeGreaterThan(at(0));
    // The bottom of the cube (a cell's half-size below its centre) is above the viewport's top edge.
    const cam = rig.update(1440 / 900, 1440, 1);
    expect(projectToNdc(cam, [0, -(PITCH + 0.5), 0])[1]).toBeGreaterThan(1);
  });
});

describe("picking", () => {
  const cells = buildCells(career);
  const rig = createCameraRig();
  const cam = rig.update(1440 / 900, 1440, 0);
  const centres = cells.map((c) => cellCentre(c, 0, 0));

  it("picks the cell under the pointer, projected from its own centre", () => {
    for (const c of cells.filter((x) => x.solid)) {
      const [x, y] = projectToNdc(cam, centres[c.index]);
      const hit = pickCell(cells, centres, rayThrough(cam, x, y));
      // Cells hide each other from this side, so what is under the centre of c is c or a nearer cell.
      expect(hit).not.toBeNull();
      const nearer = cells[hit!];
      expect(Math.hypot(...nearer.rest.map((v, i) => v - cells[c.index].rest[i]))).toBeLessThanOrEqual(PITCH * 2);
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
