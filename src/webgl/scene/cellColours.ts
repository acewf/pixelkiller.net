/**
 * The cube as the eras' colour index (#28): each project cell takes the colour of the era its project was made in, the
 * era's marker (`dot` in theme/eras.ts, read here so a palette change flows through). The cube's canvas and the era
 * stage's fold both read it, so a cell keeps its colour as it is laid into the plan, and the plan keeps it (`planStrips`).
 */
import { career, CENTRE, type Career } from "../../content/career";
import { ERAS, hexToRgb, type Rgb } from "../../theme/eras";

/** How much of its era's colour a cell shows at rest, on every face (the hero's cube and the fold); hover and the finale show all of it. */
export const REST_TINT = 0.55;

/** Per cell index (y * 9 + z * 3 + x): its era's colour, or null for a cell with no project. */
export function cellColours(source: Career = career): (Rgb | null)[] {
  const out: (Rgb | null)[] = Array.from({ length: 27 }, () => null);
  for (const p of source.projects) {
    const ch = source.chapters.find((c) => c.roles[0] === p.role);
    if (ch) out[p.cell[1] * 9 + p.cell[2] * 3 + p.cell[0]] = hexToRgb(ERAS[ch.id].dot);
  }
  return out;
}

/**
 * The plan as the fold leaves it: per square (z * 3 + x), the strips its column's cells are laid into, bottom cell first
 * (at the back, -z), each its era's colour or null. The centre column has two: the cube's centre is reserved.
 */
export function planStrips(colours: readonly (Rgb | null)[] = cellColours()): (Rgb | null)[][] {
  return Array.from({ length: 9 }, (_, s) =>
    [0, 1, 2].filter((y) => s !== CENTRE[2] * 3 + CENTRE[0] || y !== CENTRE[1]).map((y) => colours[y * 9 + s]),
  );
}
