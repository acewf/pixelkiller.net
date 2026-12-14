/** The year odometer in a corridor: which digits roll, and which colours it can be read in. Pure, so it is tested. */
import { BASE, contrast, ERAS, hexToRgb, rampAt, type Hex, type Rgb } from "@/theme/eras";
import type { Chapter } from "@/content/career";
import { mainRole } from "./chapters";

/** The year an era begins: its main role's start. */
export const eraYear = (ch: Chapter): number => mainRole(ch).start.year;

/**
 * One column per digit of `to`, each a strip of the digits it passes on the way down from `from` (the
 * years run backwards, so a counter turns downward and wraps 0 to 9). A column that does not change is one cell.
 */
export function rollDigits(from: number, to: number): number[][] {
  const a = String(from);
  const b = String(to);
  return [...b].map((c, i) => {
    const start = Number(a[i] ?? c);
    const end = Number(c);
    const steps = (start - end + 10) % 10;
    return Array.from({ length: steps + 1 }, (_, k) => (start - k + 10) % 10);
  });
}

/** Where in a corridor the odometer stands: the dark part of a ramp (upper after a dawn, lower after a dusk), or the middle of a plain one. */
export type Spot = "dawn" | "dusk" | "plain";

/** The ramp positions (0 dark .. 1 light) the odometer's box covers, for each spot. Mirrors the css in globals.css. */
const SAMPLES: Record<Spot, number[]> = { dawn: [0, 0.25, 0.5], dusk: [0.06, 0.3, 0.56], plain: [] };

const grounds = (era: Chapter, spot: Spot, behind?: Chapter): Rgb[] =>
  spot === "plain"
    ? [BASE.ground, ...(behind ? [ERAS[behind.id].tint] : [])].map(hexToRgb)
    : SAMPLES[spot].map((t) => rampAt(ERAS[era.id].ramps![spot], t));

/** Large outline numerals need 3:1, the mono line 4.5:1. */
export const NUMERAL_MIN = 3;
export const LINE_MIN = 4.5;

/** The stroke is 2px, so a colour that clears this reads firmly; one that only clears NUMERAL_MIN is the fallback. */
const NUMERAL_FIRM = 4.5;

/**
 * The incoming era's accent, or its next-best colour when the accent cannot be read on the ground under the
 * odometer: the ramp, or in a plain corridor the base ground and the tint of the era behind (`from`).
 */
export function numeralColor(to: Chapter, ramp: { era: Chapter; dir: "dawn" | "dusk" } | null, from?: Chapter): Hex {
  const under = ramp ? grounds(ramp.era, ramp.dir) : grounds(to, "plain", from);
  const p = ERAS[to.id];
  const choices = [p.acc, p.dot, p.acc2, BASE.ink];
  const reads = (min: number) => choices.find((c) => under.every((g) => contrast(g, c) >= min));
  return reads(NUMERAL_FIRM) ?? reads(NUMERAL_MIN) ?? BASE.ink;
}

/** Whether the corridor's mono line (the Signal ink) reads at 4.5:1 across the odometer's box. */
export const lineReads = (ramp: { era: Chapter; dir: "dawn" | "dusk" } | null): boolean =>
  (ramp ? grounds(ramp.era, ramp.dir) : [hexToRgb(BASE.ground)]).every((g) => contrast(g, BASE.ink) >= LINE_MIN);
