import type { ReactNode } from "react";
import type { Chapter } from "@/content/career";
import { formatRange } from "@/content/format";
import { site } from "@/content/site";
import { TransitionLink } from "../nav/TransitionLink";
import { pad } from "../SectionLabel";
import { ProjectFacts } from "../sections/ProjectFacts";
import { chapterProjects, mainRole, projectNumbers } from "./chapters";
import { EraHeader } from "./EraHeader";
import { fill } from "./toys/logic";

/**
 * One era of Work: its header, then its projects as an ordered list. The anchor `#project-<slug>` and the
 * scroll margin sit on the `li`, and the reveal on the `article` inside it, so a moving row never shifts a
 * deep link. `--w` (the era's build) is 1 until the era stage drives it. In the css tier `plate` is the era's
 * built state as an SVG (aria-hidden), standing where the stage would draw it: in the section's slot.
 */
export function EraSection({ ch, plate }: { ch: Chapter; plate?: ReactNode }) {
  const { roles, months, work } = site;
  const role = mainRole(ch);
  const projects = chapterProjects(ch);
  const tag = work.eras.decor.rowTag[ch.id];
  return (
    <section
      id={`era-${ch.id}`}
      data-era={ch.id}
      data-light={ch.light ? "" : undefined}
      aria-labelledby={`era-${ch.id}-title`}
      className="pk-era scroll-mt-24"
    >
      {/* Below 900 px the era's object stands here, in the page's flow, and scrolls with it: the stage draws it into this
          box (eras/camera `slotView`), and the css tier puts the era's plate in it. */}
      <div className="pk-slot contents max-wide:grid max-wide:place-items-center max-wide:pointer-events-none" data-slot={ch.id} aria-hidden="true">
        {plate && <div className="pk-plate">{plate}</div>}
      </div>
      <div className="shell">
        <div className="pk-era__col">
          <EraHeader ch={ch} />
          <ol className="pk-era__rows">
            {projects.map((p, i) => (
              <li key={p.slug} id={`project-${p.slug}`} className="pk-row relative scroll-mt-24 border-t border-line/16 pt-[22px]">
                <article
                  className="reveal"
                  aria-labelledby={`project-${p.slug}-title`}
                  data-tag={tag ? fill(tag, { n: i + 1, total: projects.length }) : undefined}
                >
                  <p className="label-mono mb-3.5 text-muted">
                    <i aria-hidden="true" className="pk-sq inline-block h-[6px] w-[6px] mr-[8px] align-[0.08em] border border-accent transition-[background-color] duration-(--pk-dur-1) ease-(--pk-ease-out)" />
                    <span className="text-accent">{pad(projectNumbers.get(p.slug)!)}</span> · {role.org} ·{" "}
                    {formatRange(p.start, p.end, months, roles.present)}
                  </p>
                  <h4
                    id={`project-${p.slug}-title`}
                    className="pk-row-title font-display text-row font-bold text-balance [font-stretch:112%] motion-safe:transition-[translate] motion-safe:duration-(--pk-dur-3) motion-safe:ease-(--pk-ease-out)"
                  >
                    <TransitionLink href={`/work/${p.slug}`} slug={p.slug} ret="row" className="block">
                      {p.title}
                    </TransitionLink>
                  </h4>
                  <ProjectFacts project={p} />
                </article>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
