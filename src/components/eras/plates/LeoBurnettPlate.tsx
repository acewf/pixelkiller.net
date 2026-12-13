import { POINTS } from "../props/stickers";
import { IsoBox, U } from "./iso";
import { ISO } from "./UndrdPlate";

const SEGMENTS = [-1, 0, 1].flatMap((z) => [-1, 0, 1].map((x) => ({ x, z, orange: x === -1 && z === 1 })));
/**
 * The trainer as the plate draws it: the stage's boxes (props/products) regrouped into slices that can be painted
 * back to front: heel tab, heel counter round the open collar, tongue, laces, toe. Heights are over the table's top.
 */
const T = 0.08;
const TRAINER: [number[], string][] = [
  [[-1.25, T, -0.42, 1.24, T + 0.18, 0.42], "#f2f2ed"],
  [[-1.29, T + 0.18, -0.1, -1.15, T + 0.92, 0.1], "#ff5c8a"],
  [[-1.2, T + 0.18, -0.39, -0.56, T + 0.72, 0.39], "#ffe600"],
  [[-1.0, T + 0.72, -0.23, -0.56, T + 0.72, 0.23], "#222"],
  [[-0.56, T + 0.18, -0.37, -0.2, T + 0.42, 0.37], "#d6d8dc"],
  [[-0.54, T + 0.42, -0.17, -0.22, T + 0.78, 0.17], "#ff5c8a"],
  [[-0.2, T + 0.18, -0.32, 0.62, T + 0.5, 0.32], "#d6d8dc"],
  [[-0.16, T + 0.5, -0.22, -0.02, T + 0.62, 0.22], "#ff5c8a"],
  [[0.08, T + 0.5, -0.22, 0.22, T + 0.6, 0.22], "#ff5c8a"],
  [[0.6, T + 0.18, -0.35, 0.92, T + 0.42, 0.35], "#ffe600"],
  [[0.92, T + 0.18, -0.3, 1.16, T + 0.34, 0.3], "#ffe600"],
];

/**
 * The css tier's plate for Leo Burnett (spec #28, 4.10): the turntable with its rim and ticks, its nine segments (the
 * orange one orange), the voxel trainer standing on it, and two starburst stickers. Inline SVG, decorative; shown in
 * the css tier only.
 */
export function LeoBurnettPlate() {
  return (
    <svg viewBox="-150 -120 300 205" className="pk-plate__svg" aria-hidden="true" focusable="false">
      <g transform={ISO}>
        <circle r={2.25 * U} fill="#101010" stroke="#ffe600" strokeWidth="5" strokeDasharray="2 5.9" />
        {SEGMENTS.map(({ x, z, orange }) => (
          <rect key={`${x},${z}`} x={(x - 0.43) * U} y={(z - 0.43) * U} width={0.86 * U} height={0.86 * U} fill={orange ? "#ff5b37" : "#2b2b2d"} />
        ))}
      </g>
      {TRAINER.map(([b, fill], i) => (
        <IsoBox key={i} b={b} fill={fill} />
      ))}
      {/* Bursts with a bang mark, as shapes: the plate is decorative, and its words would read into the page's text. */}
      {[
        ["#ffe600", "#0d0d0d", 70, -95],
        ["#ff5c8a", "#fff", -118, -18],
      ].map(([fill, ink, x, y]) => (
        <g key={fill} transform={`translate(${x} ${y}) scale(.5)`}>
          <polygon points={POINTS} fill={fill as string} stroke="#0d0d0d" strokeWidth="3" />
          <path d="M45 26h10l-2 36h-6zM45 68h10v10h-10z" fill={ink as string} transform="rotate(-12 50 50)" />
        </g>
      ))}
    </svg>
  );
}
