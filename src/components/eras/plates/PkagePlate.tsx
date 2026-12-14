import { Fragment } from "react";
import { at, IsoBox, U } from "./iso";
import { ISO } from "./UndrdPlate";

const MAG = "#ff2ea6";
const LIME = "#c6ff00";
const CUBE = 0.78;
const PADS = [-1, 0, 1].flatMap((z) => [-1, 0, 1].map((x) => ({ x, z, orange: x === -1 && z === 1 })));
/** The pyramid as the stage builds it (src/webgl/eras/pkage.ts): nine, four, one, each cube's colour. */
const CUBES = [
  ...[-1, 0, 1].flatMap((z) => [-1, 0, 1].map((x) => [x, 0.06, z])),
  ...[-0.5, 0.5].flatMap((z) => [-0.5, 0.5].map((x) => [x, 0.84, z])),
  [0, 1.62, 0],
].map(([x, y, z], i) => ({ x, y, z, i, fill: ["#ff2ea6", "#a1086e", "#c6ff00", "#ff7cc6", "#ff2ea6", "#fff4fb", "#ff5b37", "#a1086e", "#ff7cc6", "#c6ff00", "#ff2ea6", "#a1086e", "#ff7cc6", "#fff4fb"][i] }))
  // Back to front, then bottom to top.
  .sort((a, b) => a.x + a.z - (b.x + b.z) || a.y - b.y);

/** A rectangle on a cube's front face (z = z1), from x0 to x1 and y0 to y1. */
const front = (x0: number, x1: number, y0: number, y1: number, z: number) => `${at(x0, y0, z)} ${at(x1, y0, z)} ${at(x1, y1, z)} ${at(x0, y1, z)}`;

/**
 * The css tier's plate for Pkage (spec #28, 4.11; the artist pyramid): the nine pads, lit in a pattern, the pyramid of
 * artist cubes on them (every third turned to its portrait, the rest showing a blank name plate), the equaliser's light
 * round the plan as a ring, and the player at the front right. Inline SVG, decorative; shown in the css tier only.
 */
export function PkagePlate() {
  return (
    <svg viewBox="-150 -150 300 230" className="pk-plate__svg block h-auto w-full" aria-hidden="true" focusable="false">
      <g transform={ISO}>
        {/* The equaliser's light round the plan, as one dashed ring of bars. */}
        <circle r={2.55 * U} fill="none" stroke={LIME} strokeOpacity=".75" strokeWidth={0.5 * U} strokeDasharray="3 9" />
        {PADS.map(({ x, z, orange }, i) => (
          <rect key={i} x={(x - 0.46) * U} y={(z - 0.46) * U} width={0.92 * U} height={0.92 * U} fill={orange ? "#ff5b37" : i % 2 ? "#33102c" : (x + z) % 2 ? LIME : MAG} />
        ))}
      </g>
      {CUBES.map(({ x, y, z, i, fill }) => {
        const h = CUBE / 2;
        const z1 = z + h;
        return (
          <Fragment key={i}>
            <IsoBox b={[x - h, y, z - h, x + h, y + CUBE, z1]} fill={fill} />
            {i % 3 === 1 ? (
              <>
                <polygon points={front(x - 0.31, x + 0.31, y + 0.08, y + 0.7, z1)} fill="#1c0619" />
                <polygon points={front(x - 0.12, x + 0.12, y + 0.3, y + 0.56, z1)} fill={LIME} />
              </>
            ) : (
              <polygon points={front(x - 0.27, x + 0.27, y + 0.08, y + 0.24, z1)} fill="#1c0619" />
            )}
          </Fragment>
        );
      })}
      <IsoBox b={[1.6, 0, 0.87, 2.4, 0.5, 1.13]} fill="#3a1033" />
      <polygon points={front(1.66, 2.0, 0.12, 0.42, 1.13)} fill={MAG} />
    </svg>
  );
}
