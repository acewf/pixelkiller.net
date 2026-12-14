import { ISO } from "./UndrdPlate";

const U = 40;
const KEYS = [-1, 0, 1].flatMap((z) => [-1, 0, 1].map((x) => ({ x, z, orange: x === -1 && z === 1 })));
/** Blocks on the chain, along the grid row at z -4. */
const CHAIN = [-2, 0, 2, 4];

/**
 * The css tier's plate for Ledger (spec #28, 4.5): the device seen from above at an angle, a generic slab of our own
 * design (a square 3x3 screen of keys, the orange one orange, one round button and a cable port), its cable, and the
 * chain of blocks it links to. Inline SVG, decorative; shown in the css tier only.
 */
export function LedgerPlate() {
  return (
    <svg viewBox="-180 -125 440 235" className="pk-plate__svg block h-auto w-full" aria-hidden="true" focusable="false">
      <g transform={ISO}>
        <path d={`M0 ${-2.05 * U}V${-4 * U}H${CHAIN[CHAIN.length - 1] * U}`} stroke="#5cf2b8" strokeOpacity=".7" strokeWidth="2" fill="none" />
        {CHAIN.map((x, i) => (
          <rect
            key={x}
            x={x * U - 0.42 * U}
            y={-4.42 * U}
            width={0.84 * U}
            height={0.84 * U}
            fill="#0e0b1a"
            stroke={i === CHAIN.length - 1 ? "#5cf2b8" : "#b79cff"}
            strokeWidth="1.5"
          />
        ))}
        <rect x={-1.95 * U} y={-2.1 * U + 9} width={3.9 * U} height={6.1 * U} rx={0.7 * U} fill="#1a1530" />
        <rect x={-1.95 * U} y={-2.1 * U} width={3.9 * U} height={6.1 * U} rx={0.7 * U} fill="#15122a" stroke="#b79cff" strokeWidth="1.5" />
        <rect x={-1.64 * U} y={-1.64 * U} width={3.28 * U} height={3.28 * U} rx={0.14 * U} fill="#050411" stroke="#b79cff" strokeOpacity=".6" />
        {KEYS.map(({ x, z, orange }) => (
          <rect
            key={`${x},${z}`}
            x={(x - 0.37) * U}
            y={(z - 0.37) * U}
            width={0.74 * U}
            height={0.74 * U}
            rx={0.09 * U}
            fill={orange ? "#ff5b37" : "#4a3f7a"}
            stroke={orange ? "#ff5b37" : "#b79cff"}
            strokeOpacity=".8"
          />
        ))}
        <circle cx="0" cy={3.02 * U} r={0.5 * U} fill="#08070f" />
        <circle cx="0" cy={3.02 * U} r={0.63 * U} fill="none" stroke="#5cf2b8" strokeWidth={0.1 * U} />
        <rect x={-0.34 * U} y={-2.08 * U} width={0.68 * U} height={0.2 * U} fill="#050505" />
      </g>
    </svg>
  );
}
