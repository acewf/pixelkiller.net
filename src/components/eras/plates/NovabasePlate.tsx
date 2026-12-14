import { at, IsoBox, U } from "./iso";
import { ISO } from "./UndrdPlate";

const BLUE = "#0b4fb8";
const INK = "#10233f";
/** The course map's order (src/webgl/eras/novabase.ts): six tiles done, as the still frame shows them. */
const ORDER = [2, 1, 0, 3, 4, 5, 8, 7, 6];
const TILES = [-1, 0, 1].flatMap((z) => [-1, 0, 1].map((x) => ({ x, z, orange: x === -1 && z === 1, done: ORDER.indexOf((z + 1) * 3 + x + 1) < 6 })));
const COINS = [
  [-1.25, 2],
  [-0.75, 3],
  [-0.25, 4],
  [0.25, 4],
  [0.75, 6],
  [1.25, 7],
  [1.75, 9],
];

/**
 * The css tier's plate for Novabase (spec #28, 4.12): the lesson tiles in the player's frame (six ticked, the final
 * assessment orange), the progress bar and chart axes on the floor, the coin stacks rising along the front, the bar
 * chart and the monitor showing the course. Inline SVG, decorative; shown in the css tier only.
 */
export function NovabasePlate() {
  return (
    <svg viewBox="-150 -120 300 220" className="pk-plate__svg block h-auto w-full" aria-hidden="true" focusable="false">
      <g transform={ISO}>
        <path d={`M${-1.5 * U} ${-3.4 * U}V${-2.5 * U}H${1.7 * U}`} fill="none" stroke={INK} strokeWidth="1.5" />
        <rect x={-1.66 * U} y={-1.92 * U} width={3.32 * U} height={0.26 * U} fill={BLUE} />
        <rect x={-1.59 * U} y={-1.59 * U} width={3.18 * U} height={3.18 * U} fill="none" stroke="#b8c2d0" strokeWidth={0.14 * U} />
        <rect x={-1.5 * U} y={2.43 * U} width={4 * U} height={0.14 * U} fill="#cdd6e3" />
        <rect x={-1.5 * U} y={2.43 * U} width={U} height={0.14 * U} fill={BLUE} />
        {TILES.map(({ x, z, orange, done }, i) => (
          <g key={i} transform={`translate(${x * U} ${z * U})`}>
            <rect x={-0.43 * U} y={-0.43 * U} width={0.86 * U} height={0.86 * U} fill={orange ? "#ffbd9e" : "#f4f7fb"} stroke={orange ? "#99300f" : BLUE} strokeWidth="2.5" />
            {!done && <circle r="5" fill="none" stroke="#8a9bb5" strokeWidth="1.5" />}
          </g>
        ))}
      </g>
      {/* The ticks upright on screen, over their tiles. */}
      {TILES.filter((t) => t.done).map(({ x, z }) => (
        <path key={`${x},${z}`} transform={`translate(${at(x, 0.04, z)})`} d="M-6-1l4 4 8-8" fill="none" stroke="#2b874a" strokeWidth="3" />
      ))}
      {[0.22, 0.36, 0.5, 0.7].map((h, k) => (
        <IsoBox key={k} b={[-2.25 + k * 0.15, 0.04, -2.2, -2.14 + k * 0.15, 0.04 + h, -1.9]} fill={k === 3 ? BLUE : "#5b7fb8"} />
      ))}
      <IsoBox b={[1.95, 0, -1.1, 2.05, 0.4, -1.04]} fill="#9aa3b0" />
      <IsoBox b={[1.56, 0.36, -1.08, 2.44, 1.04, -1.0]} fill="#c9ced6" />
      <polygon points={`${at(1.6, 0.4, -1.0)} ${at(2.4, 0.4, -1.0)} ${at(2.4, 1.0, -1.0)} ${at(1.6, 1.0, -1.0)}`} fill="#f4f7fb" />
      <polygon points={`${at(1.6, 0.93, -1.0)} ${at(2.4, 0.93, -1.0)} ${at(2.4, 1.0, -1.0)} ${at(1.6, 1.0, -1.0)}`} fill={BLUE} />
      <polygon points={`${at(2.2, 0.45, -1.0)} ${at(2.36, 0.45, -1.0)} ${at(2.36, 0.52, -1.0)} ${at(2.2, 0.52, -1.0)}`} fill="#2f6fd0" />
      {COINS.map(([x, n]) => (
        <IsoBox key={x} b={[x - 0.15, 0, 1.85, x + 0.15, n * 0.06, 2.15]} fill="#e0b84f" />
      ))}
    </svg>
  );
}
