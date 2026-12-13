import { ISO } from "./UndrdPlate";

const U = 40;
const GOLD = "#ffd23f";
/** The reels on the line: the middle row three orange pixels, as the stage always settles them. */
const ROWS = [
  ["diamond", "star", "ring"],
  ["pixel", "pixel", "pixel"],
  ["star", "ring", "bars"],
] as const;
/** The 20 bulbs on the ring at ±2.5. */
const BULBS = [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].flatMap((a) => [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].filter((b) => Math.max(Math.abs(a), Math.abs(b)) === 2.5).map((b) => [a, b]));
const STAR = Array.from({ length: 10 }, (_, i) => {
  const a = (i * Math.PI) / 5 - Math.PI / 2;
  const r = (i % 2 ? 0.13 : 0.3) * U;
  return `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`;
}).join(" ");

function Symbol({ kind }: { kind: (typeof ROWS)[number][number] }) {
  switch (kind) {
    case "pixel":
      return <rect x={-0.2 * U} y={-0.2 * U} width={0.4 * U} height={0.4 * U} fill="#ff5b37" />;
    case "diamond":
      return <path d={`M0 ${-0.3 * U}L${0.3 * U} 0L0 ${0.3 * U}L${-0.3 * U} 0Z`} fill="#ff6fa0" />;
    case "star":
      return <polygon points={STAR} fill={GOLD} />;
    case "ring":
      return <circle r={0.2 * U} fill="none" stroke="#fff4e0" strokeWidth={0.11 * U} />;
    default:
      return (
        <g fill="#b79cff">
          {[-0.17, 0, 0.17].map((y) => (
            <rect key={y} x={-0.25 * U} y={(y - 0.05) * U} width={0.5 * U} height={0.1 * U} />
          ))}
        </g>
      );
  }
}

/**
 * The css tier's plate for Gamesys (spec #28, 4.7): the reels on the line (three orange pixels in the middle row),
 * our own symbols round them, the gold frame and pay line, and the ring of bulbs. Inline SVG, decorative; shown in the
 * css tier only.
 */
export function GamesysPlate() {
  return (
    <svg viewBox="-150 -100 300 200" className="pk-plate__svg" aria-hidden="true" focusable="false">
      <g transform={ISO}>
        {BULBS.map(([x, z]) => (
          <circle key={`${x},${z}`} cx={x * U} cy={z * U} r={0.12 * U} fill={GOLD} />
        ))}
        <rect x={-1.56 * U} y={-1.56 * U} width={3.12 * U} height={3.12 * U} fill="#1a0626" stroke={GOLD} strokeWidth="1.5" />
        {ROWS.map((row, j) =>
          row.map((kind, i) => (
            <g key={`${i},${j}`} transform={`translate(${(i - 1) * U} ${(j - 1) * U})`}>
              <rect x={-0.42 * U} y={-0.42 * U} width={0.84 * U} height={0.84 * U} rx={0.07 * U} fill="#160520" stroke={GOLD} strokeOpacity=".55" />
              <Symbol kind={kind} />
            </g>
          )),
        )}
        <path d={`M${-1.98 * U} 0H${-1.58 * U}M${1.58 * U} 0H${1.98 * U}`} stroke={GOLD} strokeWidth="2" />
      </g>
    </svg>
  );
}
