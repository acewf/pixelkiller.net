/** The Craft cube figure's geometry, shared by the server markup and the scrub. Isometric, in SVG user units. */

/** A cell's edge. */
export const EDGE = 18;
const RUN = EDGE * Math.cos(Math.PI / 6);
const HALF = EDGE / 2;

const points = (pts: [number, number][]) => pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");

/** A cell's three visible faces, round its centre: top (+y), left (+z) and right (+x). */
export const FACES = {
  top: points([[0, -EDGE], [RUN, -HALF], [0, 0], [-RUN, -HALF]]),
  left: points([[-RUN, -HALF], [0, 0], [0, EDGE], [-RUN, HALF]]),
  right: points([[0, 0], [RUN, -HALF], [RUN, HALF], [0, EDGE]]),
};

/**
 * Where a cell's centre sits, from the cube's centre, with the cube pulled apart by `apart`
 * (0 together, 1 fully apart). The era layers part further than the columns, so they read as layers.
 */
export function cellAt([x, y, z]: readonly number[], apart: number): [number, number] {
  const u = x - 1;
  const v = y - 1;
  const w = z - 1;
  const across = 1 + 0.75 * apart;
  const up = 1 + 1.1 * apart;
  return [(u - w) * RUN * across, (u + w) * HALF * across - v * EDGE * up];
}

export const cellTransform = (cell: readonly number[], apart: number) => {
  const [x, y] = cellAt(cell, apart);
  return `translate(${x.toFixed(2)} ${y.toFixed(2)})`;
};
