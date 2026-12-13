import type { CSSProperties } from "react";
import type { Chapter } from "@/content/career";
import { corridorGradient, ERAS } from "@/theme/eras";

/**
 * The empty stretch between two eras: no text, hidden from assistive technology. Into a light era it
 * carries the dawn ramp, out of one the dusk, as a CSS gradient bound to the corridor (the chrome reads
 * the same ramp in ground.ts, and the era stage draws it in GLSL from the same stops, after which the corridor drops
 * its gradient: `data-drawn`). Its height is the `--pk-corridor` token.
 */
export function EraCorridor({ from, to }: { from: Chapter; to: Chapter | null }) {
  const ramp = to?.light ? { era: to, dir: "dawn" as const } : from.light ? { era: from, dir: "dusk" as const } : null;
  const stops = ramp && ERAS[ramp.era.id].ramps?.[ramp.dir];
  return (
    <div
      className="pk-corridor"
      aria-hidden="true"
      data-ramp={ramp?.dir}
      data-ramp-era={ramp?.era.id}
      style={stops ? ({ "--pk-ramp": corridorGradient(stops, ramp.dir) } as CSSProperties) : undefined}
    />
  );
}
