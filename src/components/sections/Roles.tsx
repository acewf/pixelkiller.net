import type { CSSProperties } from "react";
import type { When } from "@/content/career";
import { formatRange } from "@/content/format";
import { site } from "@/content/site";
import { ERAS } from "@/theme/eras";
import { pad, SectionLabel } from "../SectionLabel";
import { RolesSync } from "./RolesSync";

/** A date as a fractional year; a missing month reads as January. */
const at = (w: When) => w.year + ((w.month ?? 1) - 1) / 12;

/** A job's length as "7 y 2 m" (a missing month reads as January, and a job is at least a month). */
function span(start: When, end: When, y: string, m: string) {
  const total = Math.max(1, Math.round((at(end) - at(start)) * 12));
  return [Math.floor(total / 12) && `${Math.floor(total / 12)} ${y}`, total % 12 && `${total % 12} ${m}`].filter(Boolean).join(" ");
}

/**
 * Roles as a compact index: one line per job, era by era, newest first, each linking to the era that holds
 * it. A short role folded into an era follows the era's own role, marked. Beside it on wide screens, the same
 * jobs on a vertical timeline (newest year at the top, a tick a year): a bar per job in its era's colour, the folded
 * ones hollow beside their era's. A row and its bar light together. The bars are a pointer-only mirror of the row
 * links (hidden from assistive tech, out of the tab order), and the open end reads "Now" once, on the axis.
 */
export function Roles() {
  const { roles, career, months } = site;
  const byId = new Map(career.roles.map((r) => [r.id, r]));
  const lines = career.chapters.flatMap((ch) => [
    ...ch.roles.map((id) => ({ role: byId.get(id)!, ch, folded: false })),
    ...ch.also.map((id) => ({ role: byId.get(id)!, ch, folded: true })),
  ]);

  // The axis runs from the end of the latest year any job touches down to the start of the first job's year.
  const first = Math.min(...career.roles.map((r) => r.start.year));
  const last = Math.max(...career.roles.flatMap((r) => [r.start.year, r.end?.year ?? r.start.year]));
  const top = last + 1;
  const y = (t: number) => `${(((top - t) / (top - first)) * 100).toFixed(3)}%`;
  const years = Array.from({ length: top - first }, (_, i) => last - i);

  return (
    <section id={roles.id} aria-labelledby="roles-title">
      <div className="shell section-y">
        <SectionLabel meta={roles} />
        <h2
          id="roles-title"
          className="mb-6 max-w-[16ch] font-display text-section font-[740] text-balance [font-stretch:114%]"
        >
          {roles.title}
        </h2>
        <p className="max-w-[60ch] text-[19px] leading-[1.5] text-pretty text-ink-soft">
          <span className="pk-roles-intro--screen">{roles.intro}</span>
          <span className="pk-roles-intro--print">{roles.introPrint}</span>
        </p>
        <RolesSync className="pk-roles-grid">
          <ol className="pk-roles">
            {lines.map(({ role, ch, folded }) => (
              <li
                key={role.id}
                data-role={role.id}
                data-now={role.end === null ? "" : undefined}
                data-fold={folded ? "" : undefined}
                style={{ "--dot": ERAS[ch.id].dot } as CSSProperties}
              >
                <p className="pk-roles__when label-mono">{formatRange(role.start, role.end, months, roles.present)}</p>
                <h3 className="pk-roles__title">
                  {role.org}
                  <span className="sr-only">, </span> <span className="pk-roles__role">{role.title}</span>
                </h3>
                <a
                  href={`#era-${ch.id}`}
                  className="pk-roles__to label-mono"
                  aria-label={(folded ? roles.foldedLinkName : roles.linkName)
                    .replace("{org}", role.org)
                    .replace("{title}", role.title)
                    .replace("{range}", formatRange(role.start, role.end, months, roles.present))
                    .replace("{n}", pad(ch.n))}
                >
                  {(folded ? roles.foldedLink : roles.eraLink).replace("{n}", pad(ch.n))}
                  <span className="sr-only">, {ch.name}</span>
                </a>
              </li>
            ))}
          </ol>
          <nav className="pk-gantt" aria-hidden="true">
            <div className="pk-gantt__axis" aria-hidden="true">
              <span className="pk-gantt__now">{roles.present}</span>
              {years.map((year) => (
                <span key={year} className="pk-gantt__year" style={{ "--y": y(year), "--mid": y(year + 0.5) } as CSSProperties}>
                  <i>{year}</i>
                </span>
              ))}
            </div>
            <ul className="pk-gantt__bars">
              {lines.map(({ role, ch, folded }) => {
                const from = role.end ? at(role.end) : top;
                const to = at(role.start);
                return (
                  <li
                    key={role.id}
                    data-role={role.id}
                    data-fold={folded ? "" : undefined}
                    data-long={!folded && role.end && at(role.end) - at(role.start) >= 6 ? "" : undefined}
                    style={{ "--y0": y(from), "--y1": y(to), "--dot": ERAS[ch.id].dot } as CSSProperties}
                  >
                    <i className="pk-gantt__fill" aria-hidden="true" />
                    <a href={`#era-${ch.id}`} className="pk-gantt__bar" tabIndex={-1}>
                      {!folded && (
                        <span className="pk-gantt__label">
                          <span className="pk-gantt__era">
                            {pad(ch.n)} {ch.name}
                          </span>
                          {role.end && (
                            <span className="pk-gantt__dur label-mono">{span(role.start, role.end, roles.yearUnit, roles.monthUnit)}</span>
                          )}
                        </span>
                      )}
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>
        </RolesSync>
      </div>
    </section>
  );
}
