import { rgbToCss } from "@/theme/eras";
import { planStrips } from "@/webgl/scene/cellColours";
import { ISO } from "./UndrdPlate";

const U = 40;
const S = 0.42 * U;
const strips = planStrips();
const SQUARES = [-1, 0, 1].flatMap((z) =>
  [-1, 0, 1].map((x) => ({ x, z, orange: x === -1 && z === 1, strips: strips[(z + 1) * 3 + x + 1] })),
);

/**
 * The css tier's plan: the nine squares and the orange cell, seen from the same angle as the era plates. It stands
 * under Work's heading, and in every era whose own plate has not been drawn yet (as the era stage's fallback does).
 * Each square is cut into its column's strips, as the era stage's fold lays the cube down (scene/cellColours
 * `planStrips`, the bottom cell at the back): a project's strip keeps a tint and an edge in its era's colour, so the
 * plate reads as the cube's index, as the hero's cube and the era list do.
 */
export function PlanPlate() {
  return (
    <svg viewBox="-150 -100 300 200" className="pk-plate__svg block h-auto w-full" aria-hidden="true" focusable="false">
      <g transform={ISO}>
        {SQUARES.map(({ x, z, orange, strips: column }) => (
          <g key={`${x},${z}`}>
            <rect
              x={x * U - S}
              y={z * U - S}
              width={2 * S}
              height={2 * S}
              fill={orange ? "#ff5b37" : "currentColor"}
              fillOpacity={orange ? 0.7 : 0.12}
              stroke={orange ? "#ff5b37" : "currentColor"}
              strokeOpacity={orange ? 1 : 0.32}
            />
            {!orange &&
              column.map((c, k) =>
                c ? (
                  <rect
                    key={k}
                    x={x * U - S + 1.5}
                    y={z * U - S + (k * 2 * S) / column.length + 1.5}
                    width={2 * S - 3}
                    height={(2 * S) / column.length - 3}
                    fill={rgbToCss(c)}
                    fillOpacity={0.5}
                    stroke={rgbToCss(c)}
                    strokeOpacity={0.9}
                  />
                ) : null,
              )}
          </g>
        ))}
      </g>
    </svg>
  );
}
