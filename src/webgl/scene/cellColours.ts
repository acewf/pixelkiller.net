/**
 * The cube as the eras' colour index (#28): each project cell takes the colour of the era its project was made in, the
 * era's marker (`dot` in theme/eras.ts, read here so a palette change flows through). The cube's canvas and the era
 * stage's fold both read it, so a cell keeps its colour as it is laid into the plan.
 */
import { career, type Career } from "../../content/career";
import { ERAS, hexToRgb, type Rgb } from "../../theme/eras";

/** Per cell index (y * 9 + z * 3 + x): its era's colour, or null for a cell with no project. */
export function cellColours(source: Career = career): (Rgb | null)[] {
  const out: (Rgb | null)[] = Array.from({ length: 27 }, () => null);
  for (const p of source.projects) {
    const ch = source.chapters.find((c) => c.roles[0] === p.role);
    if (ch) out[p.cell[1] * 9 + p.cell[2] * 3 + p.cell[0]] = hexToRgb(ERAS[ch.id].dot);
  }
  return out;
}
