import { at, IsoBox, U } from "./iso";
import { ISO } from "./UndrdPlate";

/** The logo's red and the white it stands on. */
const RED = "#ed1c24";
const WHITE = "#f4f4f4";
/** The nine plates, all pressed, the orange one holding the relic. */
const PLATES = [-1, 0, 1].flatMap((z) => [-1, 0, 1].map((x) => ({ x, z, orange: x === -1 && z === 1 })));
/** A pillar at each corner, three blocks tall, drawn back to front. */
const PILLARS = [
  [-2.1, -2.1],
  [-2.1, 2.1],
  [2.1, -2.1],
  [2.1, 2.1],
];

/**
 * The css tier's plate for Square Enix (spec #28, 4.6): the stepped dais from above at an angle, its nine pressure
 * plates pressed (a glyph lit in each), its pillars with their flames, and the relic risen over the orange plate in a
 * column of light. Inline SVG, decorative; shown in the css tier only.
 */
export function SquareEnixPlate() {
  return (
    <svg viewBox="-150 -125 300 215" className="pk-plate__svg block h-auto w-full" aria-hidden="true" focusable="false">
      <IsoBox b={[-2.3, 0, -2.3, 2.3, 0.06, 2.3]} fill="#45403d" />
      <IsoBox b={[-1.9, 0.06, -1.9, 1.9, 0.12, 1.9]} fill="#5c5450" />
      <g transform={`translate(0 ${-0.12 * 0.82 * U}) ${ISO}`}>
        <rect x={-1.5 * U} y={-1.5 * U} width={3 * U} height={3 * U} fill="#1c1a24" />
        {PLATES.map(({ x, z, orange }) => (
          <g key={`${x},${z}`} transform={`translate(${x * U} ${z * U})`}>
            <rect x={-0.43 * U} y={-0.43 * U} width={0.86 * U} height={0.86 * U} fill={orange ? "#ff5b37" : "#a8936c"} />
            {orange ? (
              <circle r={0.2 * U} fill="none" stroke={RED} strokeWidth="1.5" />
            ) : (
              <path d={x === z ? "M-8 0L0-8L8 0L0 8Z" : x > z ? "M0-9V9M-7-6L0 1L7-6" : "M-7-7H7V7H-7ZM-3-3H3V3H-3Z"} fill="none" stroke={WHITE} strokeWidth="1.6" />
            )}
          </g>
        ))}
      </g>
      {PILLARS.map(([x, z]) => (
        <g key={`${x},${z}`}>
          {[0, 1, 2].map((k) => (
            <IsoBox key={k} b={[x - 0.19 + 0.025 * k, 0.06 + 0.34 * k, z - 0.19 + 0.025 * k, x + 0.19 - 0.025 * k, 0.4 + 0.34 * k, z + 0.19 - 0.025 * k]} fill="#80705a" />
          ))}
          <ellipse cx={at(x, 1.2, z).split(",")[0]} cy={at(x, 1.2, z).split(",")[1]} rx="3.5" ry="6" fill={RED} />
        </g>
      ))}
      <path d={`M${at(-1, 0.12, 1)}L${at(-1, 2.2, 1)}`} stroke="#fff1c8" strokeOpacity=".22" strokeWidth="12" strokeLinecap="round" />
      <path d={`M${at(-1, 0.12, 1)}L${at(-1, 2.2, 1)}`} stroke="#fff1c8" strokeOpacity=".5" strokeWidth="3" strokeLinecap="round" />
      <IsoBox b={[-1.14, 0.92, 0.86, -0.86, 1.2, 1.14]} fill="#ff5b37" />
    </svg>
  );
}
