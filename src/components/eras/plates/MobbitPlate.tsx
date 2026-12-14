import { glyph } from "../props/dotfont";
import { IsoBox, U } from "./iso";
import { ISO } from "./UndrdPlate";

const AMBER = "#ffb000";
/** The board as the stage calls A 027: "NOW" on the top row, the ticket across the middle, the desk at the bottom. */
const BOARD = ["N", "O", "W", "A", "2", "7", null, ">", "3"];
const PITCH = 0.105 * U;

/** A tile's lit dots, as one path of small squares (tile centre at 0, 0). */
function dots(ch: string) {
  let d = "";
  glyph(ch).forEach((row, r) => {
    for (let c = 0; c < 5; c++) if ((row >> (4 - c)) & 1) d += `M${Math.round((c - 2.5) * PITCH + 0.6)} ${Math.round((r - 3.5) * PITCH + 0.6)}h3v3h-3z`;
  });
  return d;
}

/**
 * The css tier's plate for Mobbit (spec #28, 4.9): the dot-matrix board on the floor calling A 027, its call lamp, the
 * queue line taped to the kiosk, the kiosk and the row of six seats. Inline SVG, decorative; shown in the css tier only.
 */
export function MobbitPlate() {
  return (
    <svg viewBox="-150 -130 300 220" className="pk-plate__svg block h-auto w-full" aria-hidden="true" focusable="false">
      <g transform={ISO}>
        <path d={`M${-5 * U} ${2.5 * U}H${2.5 * U}V${-0.55 * U}`} fill="none" stroke={AMBER} strokeOpacity=".7" strokeWidth="2" strokeDasharray="7 5" />
        {BOARD.map((ch, i) => (
          <g key={i} transform={`translate(${((i % 3) - 1) * U} ${(Math.floor(i / 3) - 1) * U})`}>
            <rect x={-0.43 * U} y={-0.43 * U} width={0.86 * U} height={0.86 * U} rx="2" fill="#1a150a" stroke="#4a4234" />
            {ch ? <path d={dots(ch)} fill={AMBER} /> : <circle r={0.26 * U} fill="#ff5b37" />}
          </g>
        ))}
      </g>
      {/* One seat drawn once in each colour, then placed six times along the row (a step in x is a fixed offset here). */}
      <defs>
        {["#d9962a", "#ff8a7a"].map((c) => (
          <g key={c} id={`pk-plate-seat-${c.slice(1)}`}>
            <IsoBox b={[-1.75, 0, -2.45, -1.25, 0.65, -2.37]} fill={c} />
            <IsoBox b={[-1.75, 0, -2.37, -1.25, 0.3, -1.95]} fill={c} />
          </g>
        ))}
      </defs>
      {[0, 1, 2, 3, 4, 5].map((k) => (
        <use key={k} href={`#pk-plate-seat-${k === 3 ? "ff8a7a" : "d9962a"}`} x={Math.round(k * 0.6 * 0.707 * U)} y={Math.round(k * 0.6 * 0.409 * U)} />
      ))}
      <IsoBox b={[1.7, 0, -1.3, 2.3, 1.6, -0.9]} fill="#6b6252" />
      <IsoBox b={[1.7, 0, -0.9, 2.3, 1, -0.7]} fill="#6b6252" />
    </svg>
  );
}
