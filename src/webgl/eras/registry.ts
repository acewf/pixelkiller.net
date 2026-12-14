/**
 * Which eras have a module, and what the others are drawn with meanwhile (spec #28, 5.3 and 5.4).
 *
 * An era's module is its own chunk, imported by the director when its section is within 1.5 viewports. An era with
 * no module (yet, during the batches) is drawn by the **generic fallback**: its glow colour as light on the floor, the
 * plain plan, and the bare floor's voxel line in its flight colours, so the page works and every hand-over still
 * flies. Adding an era is one file (`./<era>.ts`, exporting `createEra`) and one line here.
 */
import type { ChapterId } from "@/content/career";
import { BASE, DATUM, ERAS, hexToRgb, type Rgb } from "@/theme/eras";
import type { EraColours, EraFactory } from "./types";

export const ERA_MODULES: Partial<Record<ChapterId, () => Promise<EraFactory>>> = {
  undrd: () => import("./undrd").then((m) => m.createEra),
  ledger: () => import("./ledger").then((m) => m.createEra),
  "square-enix": () => import("./square-enix").then((m) => m.createEra),
  gamesys: () => import("./gamesys").then((m) => m.createEra),
  "nutri-ventures": () => import("./nutri-ventures").then((m) => m.createEra),
  mobbit: () => import("./mobbit").then((m) => m.createEra),
  "leo-burnett": () => import("./leo-burnett").then((m) => m.createEra),
  pkage: () => import("./pkage").then((m) => m.createEra),
  novabase: () => import("./novabase").then((m) => m.createEra),
};

const base = hexToRgb(BASE.ground);

/** An era's cube colours (the bare floor's for null). */
export function eraColours(id: ChapterId | null): EraColours {
  if (!id) return { glow: DATUM.glow, flight: DATUM.flight.map(hexToRgb) };
  return { glow: ERAS[id].glow, flight: ERAS[id].flight.map(hexToRgb) };
}

/**
 * The light a dark era's full build adds to the ground (its tint over the Signal ground). A light era's ground is
 * its section's CSS until its module draws it (spec 5.1): none here.
 */
export function eraTint(id: ChapterId): Rgb {
  if (ERAS[id].light) return [0, 0, 0];
  const t = hexToRgb(ERAS[id].tint);
  return [t[0] - base[0], t[1] - base[1], t[2] - base[2]];
}
