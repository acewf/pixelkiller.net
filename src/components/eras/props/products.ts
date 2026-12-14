/**
 * Leo Burnett's two products (spec #28, 4.10), as lists of boxes standing on the turntable: a generic trainer and a
 * generic small car. The era's shader traces them and its cubes are cut from them, so the two agree. Original shapes:
 * no swoosh, stripes or any shoe-brand mark; no recognisable car silhouette (no round-eyed bug, no classic mini, no
 * marque's grille).
 */
import type { Rgb } from "@/theme/eras";

/** Colours by index: sole, upper, yellow, pink, dark, tyre, glass, lamp. */
export const PAL: Rgb[] = [
  [0.95, 0.95, 0.93],
  [0.84, 0.85, 0.87],
  [1, 0.9, 0],
  [1, 0.36, 0.54],
  [0.13, 0.13, 0.14],
  [0.08, 0.08, 0.09],
  [0.16, 0.2, 0.27],
  [1, 0.97, 0.82],
];

/**
 * A box of a product, standing on the table: its footprint (u from heel or tail to toe or nose, v across), its height
 * span, and its colour; a colour of -1 cuts the box out of the boxes before it (the trainer's collar opening).
 */
export type Box = readonly [u0: number, v0: number, u1: number, v1: number, y0: number, y1: number, colour: number];

/** A generic trainer: a sole, an upper with a lower toe, a heel counter round an open collar, a tongue, lace cubes, a heel tab. */
export const TRAINER: Box[] = [
  [-1.25, -0.42, 1.24, 0.42, 0, 0.18, 0],
  [-1.15, -0.37, 0.62, 0.37, 0.18, 0.42, 1],
  [-0.2, -0.32, 0.22, 0.32, 0.18, 0.58, 1],
  [0.22, -0.32, 0.62, 0.32, 0.18, 0.5, 1],
  [0.6, -0.35, 0.92, 0.35, 0.18, 0.42, 2],
  [0.9, -0.3, 1.16, 0.3, 0.18, 0.34, 2],
  [-1.2, -0.39, -0.56, 0.39, 0.18, 0.72, 2],
  [-1.0, -0.23, -0.54, 0.23, 0.46, 1, -1],
  [-1.0, -0.23, -0.54, 0.23, 0.4, 0.46, 4],
  [-0.54, -0.17, -0.22, 0.17, 0.18, 0.78, 3],
  [-0.16, -0.22, -0.02, 0.22, 0.54, 0.66, 3],
  [0.08, -0.22, 0.22, 0.22, 0.52, 0.64, 3],
  [0.32, -0.21, 0.46, 0.21, 0.46, 0.57, 3],
  [-1.29, -0.1, -1.15, 0.1, 0.4, 0.92, 3],
];

/** A generic small car in pink: four wheels, a body with a lower bonnet, lamps, a glass cabin under a white roof. No marque's shapes. */
export const CAR: Box[] = [
  [-1.0, -0.66, -0.48, 0.66, 0, 0.46, 5],
  [0.5, -0.66, 1.02, 0.66, 0, 0.46, 5],
  [-1.32, -0.56, 0.82, 0.56, 0.1, 0.54, 3],
  [0.82, -0.56, 1.34, 0.56, 0.1, 0.45, 3],
  [1.34, -0.5, 1.37, -0.26, 0.28, 0.4, 7],
  [1.34, 0.26, 1.37, 0.5, 0.28, 0.4, 7],
  [-1.35, -0.5, -1.32, -0.28, 0.32, 0.48, 2],
  [-1.35, 0.28, -1.32, 0.5, 0.32, 0.48, 2],
  [-0.92, -0.48, 0.56, 0.48, 0.54, 0.9, 6],
  [-0.82, -0.42, 0.4, 0.42, 0.9, 0.98, 0],
];

/**
 * What is at (u, v, y) in a product: -1 where it is empty, else the colour of the last box that holds the point (a box
 * that cuts empties it).
 */
export function productAt(boxes: readonly Box[], u: number, v: number, y: number): number {
  let colour = -1;
  for (const [u0, v0, u1, v1, y0, y1, c] of boxes) if (u > u0 && u < u1 && v > v0 && v < v1 && y > y0 && y < y1) colour = c < 0 ? -1 : c;
  return colour;
}
