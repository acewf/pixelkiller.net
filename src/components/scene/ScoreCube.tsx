import { career } from "@/content/career";
import { rgbToCss } from "@/theme/eras";
import { cellColours } from "@/webgl/scene/cellColours";
import { CELLS, VIEWBOX } from "../icons";

type Face = "top" | "x" | "z";

/**
 * Which cell each of the mark's 27 faces shows, from where the face sits: the top layer's tops (first nine), the +x
 * side (next nine) and the front, +z, side (last nine), in the mark's isometric projection (cos 30 = 0.866).
 */
export const FACES: readonly { points: string; face: Face; index: number }[] = CELLS.map(([points], i) => {
  const xy = points.split(" ").map((p) => p.split(",").map(Number));
  const cx = xy.reduce((s, p) => s + p[0], 0) / xy.length;
  const cy = xy.reduce((s, p) => s + p[1], 0) / xy.length;
  const r = Math.round;
  if (i < 9) {
    const sum = 2 * cy + 5;
    const diff = cx / 0.866;
    return { points, face: "top", index: 18 + r((sum - diff) / 2) * 3 + r((sum + diff) / 2) };
  }
  if (i < 18) {
    const z = r((2.165 - cx) / 0.866);
    return { points, face: "x", index: r(1.25 + 0.5 * z - cy) * 9 + z * 3 + 2 };
  }
  const x = r((cx + 2.165) / 0.866);
  return { points, face: "z", index: r(1.25 + 0.5 * x - cy) * 9 + 6 + x };
});

const colours = cellColours();
const accent = career.projects[0].cell;
const accentIndex = accent[1] * 9 + accent[2] * 3 + accent[0];

/**
 * The career cube in SVG, coloured by era (#28): the css tier's hero cube (`index`: each cell an edge and a light
 * tint in its era's colour) and Contact's closing scoreboard (`score`: every cell in its era's full colour). Cells
 * with no project are wire; the orange cell is the accent; `data-killed` (set from the session) turns a cell hollow.
 */
export function ScoreCube({ variant, className }: { variant: "index" | "score"; className?: string }) {
  return (
    <svg viewBox={VIEWBOX} aria-hidden="true" className={`pk-score pk-score--${variant} ${className ?? ""}`}>
      {FACES.map(({ points, face, index }) => {
        const c = colours[index];
        const signal = index === accentIndex;
        return (
          <polygon
            key={points}
            points={points}
            data-face={face}
            data-cell={index}
            data-hollow={c ? undefined : ""}
            data-signal={signal ? "" : undefined}
            style={c && !signal ? ({ "--c": rgbToCss(c) } as React.CSSProperties) : undefined}
          />
        );
      })}
    </svg>
  );
}
