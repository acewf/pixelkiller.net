/** The plates' view: the plan seen from above at an angle (the floor's yaw, flattened). */
export const ISO = "matrix(0.707 0.409 -0.707 0.409 0 0)";

/** The nine bosses, in plan units: each 0.82 wide at x, z in -1..1 (the orange one at x -1, z 1). */
const BOSSES = [-1, 0, 1].flatMap((z) => [-1, 0, 1].map((x) => ({ x, z, orange: x === -1 && z === 1 })));
const U = 40;
const B = 0.41 * U;
/** A boss's wall: its top drawn this far down (px), in the shade of the cube's side faces. */
const WALL = 7;

/**
 * The css tier's plate for Undrd (spec #28, 4.4): the machined block seen from above at an angle, its rim, the pocket
 * with the passes left in it, and nine bosses, the orange one orange. Inline SVG, decorative; shown in the css tier
 * only (globals.css), where the era stage does not run.
 */
export function UndrdPlate() {
  return (
    <svg viewBox="-150 -100 300 200" className="pk-plate__svg block h-auto w-full" aria-hidden="true" focusable="false">
      <g transform={ISO}>
        <rect x={-2.5 * U} y={-2.5 * U} width={5 * U} height={5 * U} fill="#1b2226" stroke="#39d0c0" strokeWidth="1.5" />
        <rect x={-2.2 * U} y={-2.2 * U} width={4.4 * U} height={4.4 * U} fill="#0a1215" stroke="#ecedee" strokeOpacity=".2" />
        <g fill="none" stroke="#39d0c0" strokeOpacity=".22">
          {[1.95, 1.7, 1.45].map((r) => (
            <rect key={r} x={-r * U} y={-r * U} width={2 * r * U} height={2 * r * U} />
          ))}
        </g>
        {BOSSES.map(({ x, z, orange }) => (
          <g key={`${x},${z}`}>
            <rect x={x * U - B} y={z * U - B + WALL} width={2 * B} height={2 * B} fill={orange ? "#a33a22" : "#3c4043"} />
            <rect x={x * U - B} y={z * U - B} width={2 * B} height={2 * B} fill={orange ? "#ff5b37" : "#9a9c9e"} />
          </g>
        ))}
      </g>
    </svg>
  );
}
