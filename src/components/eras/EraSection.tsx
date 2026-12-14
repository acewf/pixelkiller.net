import type { ReactNode } from "react";
import type { Chapter } from "@/content/career";
import { formatRange } from "@/content/format";
import { site } from "@/content/site";
import { TransitionLink } from "../nav/TransitionLink";
import { pad } from "../SectionLabel";
import { ProjectFacts } from "../sections/ProjectFacts";
import { chapterProjects, mainRole, projectNumbers } from "./chapters";
import { EraHeader } from "./EraHeader";
import { EraInView } from "./EraInView";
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
      className="pk-era relative scroll-mt-24 pb-[clamp(56px,7vw,104px)]"
    >
      {/* Below 900 px the era's object stands here, in the page's flow, and scrolls with it: the stage draws it into this
          box (eras/camera `slotView`), and the css tier puts the era's plate in it. */}
      <EraInView />
      <div className="pk-slot contents max-wide:grid max-wide:place-items-center max-wide:pointer-events-none" data-slot={ch.id} aria-hidden="true">
        {plate && (
          <div className="pk-plate pointer-events-none text-ink max-wide:w-[min(78vw,360px,calc(var(--pk-era-slot)*0.9))] wide:absolute wide:top-[50svh] wide:right-[max(4vw,32px)] wide:w-[min(34vw,480px)] wide:translate-y-[-50%]">
            {plate}
          </div>
        )}
      </div>
      <div className="shell">
        {/* From 900px the column keeps to the left: the right of the screen is the era stage's. From 1040px its right edge stops
            32px short of where the props begin (about 48vw: the stage is fixed, measured at 1280, 1440 and 1920): 48vw less the
            shell's left offset (its centring margin plus its padding, as `shell` in base.css). */}
        <div className="pk-era__col max-w-[min(640px,100%)] wide:max-w-[min(640px,52vw)] desk:max-w-[min(640px,calc(48vw_-_32px_-_max(0px,(100vw_-_1360px)/2)_-_clamp(16px,4vw,48px)))] tab:pb-16">
          <EraHeader ch={ch} />
          <ol className="grid gap-14">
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
