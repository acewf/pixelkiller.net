import { site } from "@/content/site";
import { POINTS } from "../props/stickers";
import { U } from "./iso";
import { ISO } from "./UndrdPlate";

/**
 * The trainer as the plate draws it: the model's own figures (scripts/models/freecad/era_leo_burnett.py), projected
 * as the plates' view does (iso.tsx `at`) and painted back to front. A change to the model's last, its collar line or
 * its panels is a change here.
 */
const T = 0.08;
/** The last, heel to toe: x, its outer and inner sides, its top line over the table. */
const LAST = [
  [-1.21, -0.07, 0.06, 0.74], [-1.18, -0.18, 0.16, 0.77], [-1.1, -0.29, 0.26, 0.79], [-0.9, -0.35, 0.33, 0.8], [-0.55, -0.33, 0.29, 0.77],
  [-0.2, -0.33, 0.29, 0.7], [0.15, -0.35, 0.31, 0.58], [0.5, -0.385, 0.345, 0.46], [0.8, -0.385, 0.345, 0.39], [1, -0.33, 0.31, 0.36],
  [1.12, -0.25, 0.22, 0.33], [1.18, -0.15, 0.13, 0.29], [1.215, -0.06, 0.05, 0.24],
];
/** The sole's outline in the floor plane. */
const SOLE = [
  [-1.25, 0], [-1.2, -0.3], [-0.95, -0.4], [-0.4, -0.38], [0.2, -0.41], [0.8, -0.42], [1.12, -0.32], [1.25, -0.08], [1.22, 0.16], [1.02, 0.36],
  [0.6, 0.42], [0.1, 0.33], [-0.45, 0.31], [-0.95, 0.38], [-1.2, 0.28],
];
const [HEEL, TOE, ZC] = [-1.21, 1.215, -0.02];
const UPPER = "#d8dade";
const PINK = "#ff3d8b";
const WHITE = "#f4f4f2";
const GRAPHITE = "#2a2a2a";
const LINING = "#3a3a40";

type P2 = readonly [number, number];
/** A point of the plan at height y on the plate (iso.tsx `at`, as numbers, to half a unit: the trainer is small on it). */
const px = (x: number, y: number, z: number): P2 => [Math.round((x - z) * 1.414 * U) / 2, Math.round((x + z) * 0.818 * U - y * 1.64 * U) / 2];
const pts = (list: readonly P2[]) => list.filter((p, i) => !i || p[0] !== list[i - 1][0] || p[1] !== list[i - 1][1]).map((p) => p.join(",")).join(" ");
/** A colour as the side toward the viewer wears it. */
const side = (hex: string) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.66).toString(16).padStart(2, "0")).join("")}`;
/** A line through `table` (x, value), read at x. */
function through(table: readonly (readonly number[])[], x: number, k = 1): number {
  const i = Math.max(1, table.findIndex((row) => row[0] >= x));
  const [a, b] = [table[(i < 0 ? table.length : i) - 1], table[i < 0 ? table.length - 1 : i]];
  return a[k] + ((b[k] - a[k]) * Math.min(Math.max((x - a[0]) / (b[0] - a[0]), 0), 1));
}
const steps = (x0: number, x1: number, n: number) => Array.from({ length: n + 1 }, (_, i) => x0 + ((x1 - x0) * i) / n);

/** The last's section at x: its centre, its half width and its top. */
const half = (x: number) => Math.max((through(LAST, x, 2) - through(LAST, x, 1)) / 2 - 0.03, 0.02);
const centre = (x: number) => (through(LAST, x, 2) + through(LAST, x, 1)) / 2;
const top = (x: number) => through(LAST, x, 3) + T;
/** The midsole's top, a wedge; the collar line, cut down round the ankle; the padded collar's lower edge. */
const welt = (x: number) => T + 0.24 - 0.031 * x;
const arc = (x: number, rx: number, ry: number) => T + 1.04 - ry * Math.sqrt(Math.max(0, 1 - ((x + 0.72) / rx) ** 2));
const collar = (x: number) => Math.min(top(x) - 0.02, Math.abs(x + 0.72) < 0.44 ? arc(x, 0.44, 0.42) : 9);
/** A point on the upper's wall at height y: the near side (s = 1) or the far one. */
function wall(x: number, y: number, s = 1): P2 {
  const t = Math.min(Math.max((y - T - 0.17) / (top(x) - 0.02 - T - 0.17), 0), 1);
  return px(x, y, centre(x) + s * half(x) * (1 + 0.648 * t - 1.028 * t * t));
}
/** A panel on the near wall between two lines, kept between the midsole and the collar line. */
function panel(x0: number, x1: number, lo: (x: number) => number, hi: (x: number) => number, n = 6) {
  const xs = steps(x0, x1, n);
  const low = (x: number) => Math.min(Math.max(lo(x), welt(x)), collar(x));
  return pts([...xs.map((x) => wall(x, low(x))), ...xs.reverse().map((x) => wall(x, Math.max(Math.min(hi(x), collar(x)), low(x))))]);
}
/** The roof between two lines across it (z from the centre line). */
function roof(x0: number, x1: number, z = 9, n = 4) {
  const xs = steps(x0, x1, n);
  const edge = (x: number, s: number) => px(x, top(x) - 0.02, centre(x) + s * Math.min(z, 0.62 * half(x)));
  return pts([...xs.map((x) => edge(x, 1)), ...xs.reverse().map((x) => edge(x, -1))]);
}

const floor = () => T;
const COUNTER = [[-1.4, 0.64], [-1, 0.6], [-0.76, 0.5], [-0.6, 0]];
const MUD = [[0.05, 0], [0.45, 0.27], [0.93, 0.31], [1, 0.6]];
/** The near wall's panels, back to front: the upper, the heel counter, the quarter panel, the padded collar, the mudguard, the toe bumper. */
const WALL: [string, string][] = [
  [UPPER, panel(HEEL, TOE, floor, () => 9, 10)],
  [PINK, panel(HEEL, -0.6, floor, (x) => T + through(COUNTER, x), 4)],
  [WHITE, panel(-0.44, 0.1, (x) => T + (x + 0.14) * 3.46, (x) => T + (x + 0.5) * 2.65, 4)],
  [WHITE, panel(HEEL, -0.36, (x) => arc(x, 0.64, 0.5), () => 9, 8)],
  [GRAPHITE, panel(0.05, TOE, floor, (x) => T + through(MUD, x), 8)],
  [WHITE, panel(1.04, TOE, floor, () => T + 0.275, 3)],
];
/** The roof: the heel's collar, the eyestay and the throat in it, the toe box and its cap. */
const ROOF: [string, string][] = [
  [WHITE, roof(HEEL, -1.07, 9, 2)],
  [PINK, roof(-0.37, 0.64)],
  [LINING, roof(-0.37, 0.5, 0.105)],
  [UPPER, roof(0.64, 1)],
  [GRAPHITE, roof(1, TOE)],
];
/** The hole the foot goes in: the lining between the far rim and the near one. */
const HOLE = (() => {
  const xs = steps(-1.07, -0.37, 6);
  return pts([...xs.map((x) => wall(x, collar(x), -1)), ...xs.reverse().map((x) => wall(x, collar(x)))]);
})();
/** Five pairs of eyelets, the laces crossed between them with a bar at each end, the tongue's top and the heel's pull loop. */
const EYES = [0, 1, 2, 3, 4].map((k) => [-1, 1].map((s) => px(-0.26 + k * 0.19, top(-0.26 + k * 0.19) + 0.01, ZC + s * 0.18)));
const EYELETS = EYES.flat().map((p) => `M${p}h0`).join("");
const LACES = `M${EYES[0][0]}L${EYES[0][1]}${[0, 1, 2, 3].map((k) => `L${EYES[k + 1][0]}M${EYES[k][0]}L${EYES[k + 1][1]}`).join("")}L${EYES[4][0]}`;
const TONGUE = pts([px(-0.33, T + 0.73, ZC - 0.13), px(-0.33, T + 0.73, ZC + 0.13), px(-0.58, T + 0.9, ZC + 0.13), px(-0.58, T + 0.9, ZC - 0.13)]);
const LOOP = pts(steps(0, 5.5, 9).map((a) => px(-1.2 + 0.09 * Math.cos(a), T + 0.74 + 0.12 * Math.sin(a), ZC)));

/** The sole: its outline smoothed, the wall the viewer sees (a prism's silhouette), its top, and the tread along its near edge. */
const OUTLINE = SOLE.flatMap((p, i) => {
  const [a, b, c] = [SOLE[(i + SOLE.length - 1) % SOLE.length], SOLE[(i + 1) % SOLE.length], SOLE[(i + 2) % SOLE.length]];
  return [p, [0, 1].map((k) => (-a[k] + 9 * p[k] + 9 * b[k] - c[k]) / 16)];
});
/** The outline's chain along the plate's lower edge (toward the viewer), right to left, at height y. */
function near(y: (x: number) => number, grow = 1) {
  const all = OUTLINE.map(([x, z]) => px(x * grow, y(x), z * grow));
  const [l, r] = [all.reduce((m, p, i) => (p[0] < all[m][0] ? i : m), 0), all.reduce((m, p, i) => (p[0] > all[m][0] ? i : m), 0)];
  return Array.from({ length: ((l - r + all.length) % all.length) + 1 }, (_, i) => all[(r + i) % all.length]);
}
const MID_TOP = OUTLINE.map(([x, z]) => px(x, welt(x), z));
const MID_WALL = pts([...near(() => T + 0.05), ...near(welt).reverse()]);
const TREAD = `M${near(() => T + 0.02, 1.03).join("L")}`;

const SEGMENTS = [-1, 0, 1].flatMap((z) => [-1, 0, 1].map((x) => ({ x, z, orange: x === -1 && z === 1 })));
const tile = (x: number, z: number) => `M${(x - 0.43) * U} ${(z - 0.43) * U}h${0.86 * U}v${0.86 * U}h${-0.86 * U}z`;
/** The rim's sixteen ticks as one dashed circle: its length a tick and the gap to the next (every fourth is pink). */
const TICK_R = 2.18 * U;
const TICK = (2 * Math.PI * TICK_R) / 16;
/** The stickers: the word, the burst's colour, the word's, where and how large. */
const STICKERS = [
  [PINK, "#0b0b0b", 74, -116, 0.56],
  ["#0b0b0b", "#ffe600", -132, -52, 0.48],
] as const;

/**
 * The css tier's plate for Leo Burnett (spec #28, 4.10): the graphite turntable with its sixteen ticks, its nine
 * segments (the orange one orange), the trainer standing on it as the model is cut, and the two starburst stickers
 * with their words. Inline SVG, decorative; shown in the css tier only.
 */
export function LeoBurnettPlate() {
  return (
    <svg viewBox="-150 -120 300 205" className="pk-plate__svg block h-auto w-full" aria-hidden="true" focusable="false">
      <defs>
        <polygon id="pk-plate-burst" points={POINTS} />
      </defs>
      <g transform={ISO}>
        <circle r={2.3 * U} fill="#161616" />
        <g transform="translate(-5 -5)">
          <circle r={2.3 * U} fill={GRAPHITE} />
          <circle r={2.06 * U} fill="#0e0e0e" />
          <circle r={TICK_R} fill="none" stroke="#ffe600" strokeWidth={0.14 * U} strokeDasharray={`1.4 ${(TICK - 1.4).toFixed(2)}`} strokeDashoffset=".7" />
          <circle r={TICK_R} fill="none" stroke={PINK} strokeWidth={0.14 * U} strokeDasharray={`1.4 ${(TICK * 4 - 1.4).toFixed(2)}`} strokeDashoffset=".7" />
          <path d={SEGMENTS.filter((s) => !s.orange).map((s) => tile(s.x, s.z)).join("")} fill="#2b2b2d" />
          <path d={tile(-1, 1)} fill="#ff5b37" />
        </g>
      </g>
      <polygon points={LOOP} fill="none" stroke={GRAPHITE} strokeWidth="2" />
      <path d={TREAD} fill="none" stroke="#3c3c3e" strokeWidth="3.2" strokeDasharray="2.4 2" />
      <path d={TREAD} fill="none" stroke="#3c3c3e" strokeWidth="1.6" transform="translate(0 -1.2)" />
      <polygon points={MID_WALL} fill={side(WHITE)} />
      <polygon points={pts(MID_TOP)} fill={WHITE} />
      {WALL.map(([fill, points], i) => (
        <polygon key={i} points={points} fill={side(fill)} />
      ))}
      {ROOF.map(([fill, points], i) => (
        <polygon key={i} points={points} fill={fill} />
      ))}
      <polygon points={HOLE} fill={LINING} stroke={WHITE} strokeWidth="1" strokeLinejoin="round" />
      <polygon points={TONGUE} fill={PINK} stroke={PINK} strokeWidth="2" strokeLinejoin="round" />
      <path d={EYELETS} stroke={GRAPHITE} strokeWidth="3.4" strokeLinecap="round" />
      <path d={LACES} fill="none" stroke={WHITE} strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      {/* The stage's stickers (props/stickers.ts), with its words: the plate is aria-hidden, so they are not read out. */}
      <g className="font-display text-[23px] font-black tracking-[-0.02em] [font-stretch:112%]" textAnchor="middle">
        {STICKERS.map(([fill, ink, x, y, k], i) => (
          <g key={fill} transform={`translate(${x} ${y}) scale(${k})`}>
            <use href="#pk-plate-burst" x="4" y="5" fill="#0b0b0b" />
            <use href="#pk-plate-burst" fill={fill} stroke="#0b0b0b" strokeWidth="3" />
            <text x="50" y="59" fill={ink} transform="rotate(-12 50 50)">
              {site.work.eras.stage.leo.stickers[i]}
            </text>
          </g>
        ))}
      </g>
    </svg>
  );
}
