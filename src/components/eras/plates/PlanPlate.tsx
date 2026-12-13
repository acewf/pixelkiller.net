import { ISO } from "./UndrdPlate";

const SQUARES = [-1, 0, 1].flatMap((z) => [-1, 0, 1].map((x) => ({ x, z, orange: x === -1 && z === 1 })));
const U = 40;
const S = 0.42 * U;

/**
 * The css tier's plan: the nine squares and the orange cell, seen from the same angle as the era plates. It stands
 * under Work's heading, and in every era whose own plate has not been drawn yet (as the era stage's fallback does).
 */
export function PlanPlate() {
  return (
    <svg viewBox="-150 -100 300 200" className="pk-plate__svg" aria-hidden="true" focusable="false">
      <g transform={ISO}>
        {SQUARES.map(({ x, z, orange }) => (
          <rect
            key={`${x},${z}`}
            x={x * U - S}
            y={z * U - S}
            width={2 * S}
            height={2 * S}
            fill={orange ? "#ff5b37" : "currentColor"}
            fillOpacity={orange ? 0.7 : 0.12}
            stroke={orange ? "#ff5b37" : "currentColor"}
            strokeOpacity={orange ? 1 : 0.32}
          />
        ))}
      </g>
    </svg>
  );
}
