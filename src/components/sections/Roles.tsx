import type { CSSProperties } from "react";
import { formatRange } from "@/content/format";
import { site } from "@/content/site";
import { ERAS } from "@/theme/eras";
import { pad, SectionLabel } from "../SectionLabel";

/**
 * Roles as a compact index: one line per job, era by era, newest first, each linking to the era that holds
 * it. A short role folded into an era follows the era's own role, marked.
 */
export function Roles() {
  const { roles, career, months } = site;
  const byId = new Map(career.roles.map((r) => [r.id, r]));
  const lines = career.chapters.flatMap((ch) => [
    ...ch.roles.map((id) => ({ role: byId.get(id)!, ch, folded: false })),
    ...ch.also.map((id) => ({ role: byId.get(id)!, ch, folded: true })),
  ]);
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
        <p className="max-w-[60ch] text-[19px] leading-[1.5] text-pretty text-ink-soft">{roles.intro}</p>
        <ol className="pk-roles">
          {lines.map(({ role, ch, folded }) => {
            return (
              <li key={role.id} data-now={role.end === null ? "" : undefined} data-fold={folded ? "" : undefined}>
                <p className="pk-roles__when label-mono">{formatRange(role.start, role.end, months, roles.present)}</p>
                <h3 className="pk-roles__title">
                  {role.org}
                  <span className="sr-only">, </span> <span>{role.title}</span>
                </h3>
                <a
                  href={`#era-${ch.id}`}
                  className="pk-roles__to label-mono"
                  style={{ "--dot": ERAS[ch.id].dot } as CSSProperties}
                >
                  {(folded ? roles.foldedLink : roles.eraLink).replace("{n}", pad(ch.n))}
                  <span className="sr-only">, {ch.name}</span>
                </a>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
