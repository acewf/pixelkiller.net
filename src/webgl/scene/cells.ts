/**
 * The cube's 27 cells: where they sit, which project fills each, picking, and
 * the hover pop. Pure data and maths, no GL.
 */
import type { Career } from "../../content/career";
import { CENTRE } from "../../content/career";
import { bezier, dur, ease } from "../../motion/tokens";
import type { CellInfo } from "../core/types";
import type { Ray, Vec3 } from "./camera";

/** Distance between cell centres, in world units. */
export const PITCH = 1.08;
/** A solid cell is drawn a little smaller than its slot, which leaves the seam between cells. */
export const CELL_SCALE = 0.97;
/** How far a hovered cell lifts outward, in world units: 0.15 of a cell. */
export const POP_DISTANCE = 0.15 * PITCH;
/** A dead cell shrinks to this share of a live one and turns to wire. */
export const DEAD_SCALE = 0.86;

export interface SceneCell extends CellInfo {
  x: number;
  y: number;
  z: number;
  /** A project fills it: drawn solid. Everything else is hollow (wire). */
  solid: boolean;
  /** The centre cell: hidden inside the cube, never drawn or picked. */
  reserved: boolean;
  /** The one lit orange; it also lights its neighbours. */
  accent: boolean;
  /** Centre of the slot, before the idle bob and the pop. */
  rest: Vec3;
}

export const cellIndex = (x: number, y: number, z: number) => y * 9 + z * 3 + x;

/**
 * Maps career.ts onto the cube. Cells with a project are solid, the rest hollow,
 * the centre reserved. The accent cell is the newest project's.
 */
export function buildCells(career: Career): SceneCell[] {
  const byCell = new Map(career.projects.map((p) => [p.cell.join(","), p]));
  const accent = career.projects[0]?.cell.join(",");
  const cells: SceneCell[] = [];
  for (let y = 0; y < 3; y++) {
    for (let z = 0; z < 3; z++) {
      for (let x = 0; x < 3; x++) {
        const key = `${x},${y},${z}`;
        const project = byCell.get(key);
        cells.push({
          index: cellIndex(x, y, z),
          cell: [x, y, z],
          x,
          y,
          z,
          slug: project?.slug ?? null,
          title: project?.title ?? null,
          solid: Boolean(project),
          reserved: key === CENTRE.join(","),
          accent: key === accent,
          rest: [(x - 1) * PITCH, (y - 1) * PITCH, (z - 1) * PITCH],
        });
      }
    }
  }
  return cells;
}

/** The slot's centre with the idle bob and the pop applied (pop moves it outward from the cube's centre). */
export function cellCentre(cell: SceneCell, bobY: number, pop: number): Vec3 {
  const len = Math.hypot(cell.x - 1, cell.y - 1, cell.z - 1) || 1;
  const push = (pop * POP_DISTANCE) / len;
  return [cell.rest[0] + (cell.x - 1) * push, cell.rest[1] + (cell.y - 1) * push + bobY, cell.rest[2] + (cell.z - 1) * push];
}

/** Distance along the ray to the box of half-size `half` at `centre`, or null on a miss. */
export function rayBox(ray: Ray, centre: Vec3, half: number): number | null {
  let t0 = -Infinity;
  let t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    const inv = 1 / ray.dir[i];
    let a = (centre[i] - half - ray.origin[i]) * inv;
    let b = (centre[i] + half - ray.origin[i]) * inv;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
    if (t0 > t1) return null;
  }
  return t1 < 0 ? null : t0;
}

/**
 * The cell under a ray. A solid cell wins over a hollow one even when the
 * hollow one is nearer, so the wire frames never steal the project cells.
 */
export function pickCell(cells: readonly SceneCell[], centres: readonly Vec3[], ray: Ray): number | null {
  let solid: { index: number; t: number } | null = null;
  let hollow: { index: number; t: number } | null = null;
  for (const cell of cells) {
    if (cell.reserved) continue;
    const t = rayBox(ray, centres[cell.index], 0.5);
    if (t === null) continue;
    const slot = cell.solid ? solid : hollow;
    if (!slot || t < slot.t) {
      if (cell.solid) solid = { index: cell.index, t };
      else hollow = { index: cell.index, t };
    }
  }
  return (solid ?? hollow)?.index ?? null;
}

/**
 * A 0..1 value that eases toward a target: in over `dur-2` with ease-snap (a
 * small overshoot), out over `dur-3` with ease-out, as the hover choreography asks.
 * Retargeting mid-move starts from where it is.
 */
export class Tween {
  value = 0;
  private from = 0;
  private to = 0;
  private start = 0;

  setTarget(target: number, now: number) {
    if (target === this.to) return;
    this.from = this.value;
    this.to = target;
    this.start = now;
  }

  step(now: number): number {
    const rising = this.to > this.from;
    const seconds = (rising ? dur[2] : dur[3]) / 1000;
    const progress = Math.min(1, Math.max(0, (now - this.start) / seconds));
    this.value = this.from + (this.to - this.from) * bezier(rising ? ease.snap : ease.out, progress);
    return this.value;
  }

  /** True once the value has reached its target. */
  get settled() {
    return Math.abs(this.value - this.to) < 1e-4;
  }

  /** Jumps to the target at once (reduced motion). */
  snap(target: number) {
    this.value = this.from = this.to = target;
  }
}
