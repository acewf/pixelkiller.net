import type { CSSProperties } from "react";
import type { When } from "@/content/career";
import { formatRange } from "@/content/format";
import { site } from "@/content/site";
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
  // A label rides its bar's top edge, so two jobs that start within a few weeks of each other would stack their labels. Each
  // label carries its distance below the previous label, as a share of the list's height; the CSS turns it into px
  // (the list is a size container) and pushes the label down to a minimum separation.
  let prevTop: number | null = null;
  const gaps = new Map<string, number>();
  for (const { role, folded } of lines) {
    if (folded) continue;
    const t = role.end ? at(role.end) : top;
    if (prevTop !== null) gaps.set(role.id, (prevTop - t) / (top - first));
    prevTop = t;
  }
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
          <span className="pk-roles-intro--print hidden">{roles.introPrint}</span>
        </p>
        <RolesSync className="pk-roles-grid mt-[clamp(40px,5vw,64px)] desk:grid desk:grid-cols-[minmax(0,600px)_minmax(0,1fr)] desk:gap-x-[clamp(40px,5vw,80px)]">
          <ol className="pk-roles max-w-[720px]">
            {lines.map(({ role, ch, folded }) => (
              <li
                key={role.id}
                data-role={role.id}
                data-now={role.end === null ? "" : undefined}
                data-fold={folded ? "" : undefined}
                data-swatch={ch.id}
              >
                <p className="pk-roles__when label-mono text-muted max-tab:col-span-full">{formatRange(role.start, role.end, months, roles.present)}</p>
                <h3 className="pk-roles__title font-display text-[19px] leading-[1.2] font-bold font-stretch-110%">
                  {role.org}
                  <span className="sr-only">, </span> <span className="block text-[15px] font-medium font-stretch-100% text-ink-soft">{role.title}</span>
                </h3>
                <a
                  href={`#era-${ch.id}`}
                  className="pk-roles__to label-mono inline-flex min-h-11 items-center gap-2 text-ink [&:hover]:text-accent"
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
          <nav
            className="pk-gantt max-desk:hidden desk:relative desk:border-t desk:border-t-[color-mix(in_srgb,var(--pk-line)_16%,transparent)]"
            aria-hidden="true"
          >
            <div className="absolute inset-0 m-0 list-none p-0" aria-hidden="true">
              <span className="pk-gantt__now absolute -top-px right-0 left-0 border-t-2 border-t-accent pt-1.5 text-right font-mono text-[12px] leading-none font-medium tracking-[0.08em] text-accent uppercase">{roles.present}</span>
              {years.map((year) => (
                <span
                  key={year}
                  className="pk-gantt__year absolute right-0 left-0 border-t border-t-[color-mix(in_srgb,var(--pk-line)_8%,transparent)]"
                  style={{ "--y": y(year), "--mid": y(year + 0.5) } as CSSProperties}>
                  <i>{year}</i>
                </span>
              ))}
            </div>
            <ul className="pk-gantt__bars absolute inset-0 m-0 list-none p-0">
              {lines.map(({ role, ch, folded }) => {
                const from = role.end ? at(role.end) : top;
                const to = at(role.start);
                return (
                  <li
                    key={role.id}
                    data-role={role.id}
                    data-fold={folded ? "" : undefined}
                    data-long={!folded && role.end && at(role.end) - at(role.start) >= 6 ? "" : undefined}
                    data-swatch={ch.id}
                    style={{ "--y0": y(from), "--y1": y(to) } as CSSProperties}
                  >
                    <i
                      className="pk-gantt__fill pointer-events-none absolute top-0 left-0 z-1 h-full min-h-[3px] origin-[50%_0]"
                      aria-hidden="true"
                    />
                    {/* At least 24px tall, a usable target, while the fill under it keeps the job's own length. */}
                    <a
                      href={`#era-${ch.id}`}
                      className="pk-gantt__bar absolute top-0 right-0 left-0 block h-[max(100%,24px)] text-muted focus-visible:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent [&:hover]:text-ink"
                      tabIndex={-1}
                    >
                      {!folded && (
                        <span
                          className="pk-gantt__label absolute top-[3px] right-0 flex items-baseline justify-between gap-3 whitespace-nowrap"
                          style={gaps.has(role.id) ? ({ "--gap": gaps.get(role.id)!.toFixed(5) } as CSSProperties) : undefined}
                        >
                          <span className="pk-gantt__era font-display text-[15px] leading-[1.1] font-bold font-stretch-110% text-ink-soft">
                            {pad(ch.n)} {ch.name}
                          </span>
                          {role.end && (
                            <span className="label-mono text-muted">{span(role.start, role.end, roles.yearUnit, roles.monthUnit)}</span>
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
