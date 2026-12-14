import type { Chapter } from "@/content/career";
import { site } from "@/content/site";
import { pad } from "../SectionLabel";
import { mainRole } from "./chapters";
import { CorridorYear } from "./CorridorYear";
import { eraYear, numeralColor } from "./odometer";

/**
 * The empty stretch between two eras: no text, hidden from assistive technology. Into a light era it
 * carries the dawn ramp, out of one the dusk, as a CSS gradient bound to the corridor (globals.css, keyed on its
 * data-ramp and data-ramp-era; the chrome reads the same ramp in ground.ts, and the era stage draws it in GLSL from the
 * same stops, after which the corridor drops its gradient: `data-drawn`). Its height is the `--pk-corridor` token. It carries the year odometer for the
 * era it leads into (none after the last era).
 */
export function EraCorridor({ from, to }: { from: Chapter; to: Chapter | null }) {
  const ramp = to?.light ? { era: to, dir: "dawn" as const } : from.light ? { era: from, dir: "dusk" as const } : null;
  const { work, career } = site;
  const place = to && mainRole(to).place;
  return (
    <div
      // The era stage draws the same ramp, bound to the corridor, once it runs there (data-drawn).
      className="pk-corridor relative h-(--pk-corridor) data-ramp:h-(--pk-corridor-light) data-ramp:bg-(image:--pk-ramp) data-ramp:data-drawn:bg-none"
      aria-hidden="true"
      data-ramp={ramp?.dir}
      data-ramp-era={ramp?.era.id}
    >
      {to && (
        <CorridorYear
          from={eraYear(from)}
          to={eraYear(to)}
          line={`${work.eras.meta} ${pad(to.n)} / ${pad(career.chapters.length)}${place ? ` · ${place}` : ""}`}
          color={numeralColor(to, ramp, from)}
          spot={ramp?.dir ?? "plain"}
        />
      )}
    </div>
  );
}
