import { CRITTER_STYLE } from "../props/critters";
import { ISO } from "./UndrdPlate";

const U = 40;
const NAVY = "#1b1f3b";
const PLOTS = [-1, 0, 1].flatMap((z) => [-1, 0, 1].map((x) => ({ x, z, orange: x === -1 && z === 1 })));
const homes = new Set(CRITTER_STYLE.critters.map((k) => `${k.cell[0] - 1},${k.cell[1] - 1}`));
/** Two hills on the horizon behind the plots: a ridge line, a fill and where the fill stops (behind the plots). */
const HILLS = [
  ["M-170 -58Q-100 -84 -30 -62T110 -66T170 -60", "#a1dba0", -30],
  ["M-170 -44Q-70 -64 20 -48T170 -50", "#78c98f", -18],
] as const;
/** A plan point on the plate, as ISO draws it. */
const at = (x: number, z: number) => [0.707 * U * (x - z), 0.409 * U * (x + z)] as const;

/**
 * The css tier's plate for Nutri-Ventures (spec #28, 4.8): two hills behind, the nine plots (the orange one orange),
 * holes in five of them and a tuft of leaves in the other four, and the five creatures standing in their holes,
 * drawn small and simple in their colours. Inline SVG, decorative; shown in the css tier only.
 */
export function NutriPlate() {
  return (
    <svg viewBox="-150 -110 300 210" className="pk-plate__svg block h-auto w-full" aria-hidden="true" focusable="false">
      <defs>
        {HILLS.map(([, fill], i) => (
          <linearGradient key={fill} id={`pk-nv-hill-${i}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset=".45" stopColor={fill} />
            <stop offset="1" stopColor={fill} stopOpacity="0" />
          </linearGradient>
        ))}
      </defs>
      {HILLS.map(([top, fill, foot], i) => (
        <g key={fill}>
          <path d={`${top}V${foot}H-170Z`} fill={`url(#pk-nv-hill-${i})`} />
          <path d={top} fill="none" stroke={NAVY} strokeWidth="2" />
        </g>
      ))}
      <g transform={ISO} stroke={NAVY} strokeWidth="2">
        {PLOTS.map(({ x, z, orange }) => (
          <g key={`${x},${z}`}>
            <rect
              x={(x - 0.455) * U}
              y={(z - 0.455) * U}
              width={0.91 * U}
              height={0.91 * U}
              rx={0.14 * U}
              fill={orange ? "#ff8c5c" : (x + z) % 2 ? "#edb066" : "#f5c780"}
            />
            {homes.has(`${x},${z}`) ? (
              <circle cx={x * U} cy={z * U} r={0.36 * U} fill="#33213a" />
            ) : (
              <path d={`M${x * U} ${z * U}l-6 -6M${x * U} ${z * U}l6 -6M${x * U} ${z * U}v-9`} stroke="#3fa862" strokeWidth="3" strokeLinecap="round" />
            )}
          </g>
        ))}
      </g>
      {CRITTER_STYLE.critters.map((k) => {
        const [cx, cy] = at(k.cell[0] - 1, k.cell[1] - 1);
        const r = 13 * k.scale;
        return (
          <g key={k.colour} transform={`translate(${cx.toFixed(1)} ${(cy - r * 0.8).toFixed(1)})`} stroke={NAVY} strokeWidth="1.6">
            <ellipse rx={r * 1.08} ry={r} fill={k.colour} />
            <ellipse cy={r * 0.42} rx={r * 0.62} ry={r * 0.34} fill={k.light} />
            <circle cx={-r * 0.36} cy={-r * 0.2} r={r * 0.3} fill="#fffdf6" />
            <circle cx={r * 0.36} cy={-r * 0.2} r={r * 0.3} fill="#fffdf6" />
            <circle cx={-r * 0.36} cy={-r * 0.16} r={r * 0.13} fill={NAVY} stroke="none" />
            <circle cx={r * 0.36} cy={-r * 0.16} r={r * 0.13} fill={NAVY} stroke="none" />
          </g>
        );
      })}
    </svg>
  );
}
