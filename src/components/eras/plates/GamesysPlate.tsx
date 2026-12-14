import { ISO } from "./UndrdPlate";

const U = 40;
const RED = "#e43229";
const CHROME = "#eef0f3";
const IVORY = "#f6ece4";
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
/** Every symbol's crisp dark outline. */
const EDGE = { stroke: "#1a0808", strokeWidth: 1.2 };

function Symbol({ kind }: { kind: (typeof ROWS)[number][number] }) {
  switch (kind) {
    case "pixel":
      return <rect x={-0.21 * U} y={-0.21 * U} width={0.42 * U} height={0.42 * U} rx={0.05 * U} fill="#ff5b37" {...EDGE} />;
    case "diamond":
      return <path d={`M0 ${-0.32 * U}L${0.3 * U} 0L0 ${0.32 * U}L${-0.3 * U} 0Z`} fill="#29a0ff" {...EDGE} />;
    case "star":
      return <polygon points={STAR} fill="#ffc433" {...EDGE} />;
    case "ring":
      return <circle r={0.19 * U} fill="none" stroke="#1fc773" strokeWidth={0.13 * U} />;
    default:
      return (
        <g fill="#3d3f47" {...EDGE}>
          {[-0.17, 0, 0.17].map((y) => (
            <rect key={y} x={-0.26 * U} y={(y - 0.055) * U} width={0.52 * U} height={0.11 * U} />
          ))}
        </g>
      );
  }
}

/**
 * The css tier's plate for Gamesys (spec #28, 4.7): the cabinet's red lacquer frame with its chrome bead, three ivory
 * reels on the line (three orange pixels in the middle row, boxed), our own symbols round them, the pay-line pointers,
 * and the ring of bulbs. Inline SVG, decorative; shown in the css tier only.
 */
export function GamesysPlate() {
  return (
    <svg viewBox="-150 -100 300 200" className="pk-plate__svg block h-auto w-full" aria-hidden="true" focusable="false">
      <g transform={ISO}>
        {BULBS.map(([x, z]) => (
          <circle key={`${x},${z}`} cx={x * U} cy={z * U} r={0.1 * U} fill="#fff6ea" stroke={RED} strokeWidth="1" />
        ))}
        <rect x={-1.93 * U} y={-1.93 * U} width={3.86 * U} height={3.86 * U} rx={0.44 * U} fill={RED} stroke="#8e1916" strokeWidth="2" />
        <rect x={-1.62 * U} y={-1.62 * U} width={3.24 * U} height={3.24 * U} rx={0.12 * U} fill="none" stroke={CHROME} strokeWidth="3" />
        <rect x={-1.54 * U} y={-1.54 * U} width={3.08 * U} height={3.08 * U} rx={0.05 * U} fill={IVORY} />
        {ROWS.map((row, j) =>
          row.map((kind, i) => (
            <g key={`${i},${j}`} transform={`translate(${(i - 1) * U} ${(j - 1) * U})`}>
              {j === 1 && <rect x={-0.43 * U} y={-0.43 * U} width={0.86 * U} height={0.86 * U} rx={0.08 * U} fill="none" stroke="#4d0d0b" strokeWidth="1.2" />}
              <Symbol kind={kind} />
            </g>
          )),
        )}
        {[-0.5, 0.5].map((x) => (
          <rect key={x} x={(x - 0.034) * U} y={-1.54 * U} width={0.068 * U} height={3.08 * U} fill={CHROME} stroke="#7b838e" strokeWidth=".6" />
        ))}
        <path d={`M${-1.98 * U} ${-0.11 * U}L${-1.74 * U} 0L${-1.98 * U} ${0.11 * U}ZM${1.98 * U} ${-0.11 * U}L${1.74 * U} 0L${1.98 * U} ${0.11 * U}Z`} fill={IVORY} />
      </g>
    </svg>
  );
}
