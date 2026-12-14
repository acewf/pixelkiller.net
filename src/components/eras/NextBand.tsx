import type { CSSProperties } from "react";
import type { Project } from "@/content/career";
import { site } from "@/content/site";
import { corridorGradient, ERAS } from "@/theme/eras";
import { ArrowRight } from "../icons";
import { TransitionLink } from "../nav/TransitionLink";
import { pad } from "../SectionLabel";
import { projectChapter, workOrder } from "./chapters";

/**
 * The end of a project's panel: a full-width band in the next project's era, on that era's ground, that names the
 * next project and kills through to it. Where a light era is on either side, the ground ramps between the two as a
 * corridor does on the home page (its dawn into a light era, its dusk out of one), and the chrome follows the ramp.
 */
export function NextBand({ from, to }: { from: Project; to: Project }) {
  const { work, career } = site;
  // The last project's band leads back to the first, and says so.
  const wraps = workOrder.findIndex((q) => q.slug === to.slug) <= workOrder.findIndex((q) => q.slug === from.slug);
  const a = projectChapter(from);
  const b = projectChapter(to);
  const ramp = ERAS[b.id].ramps && !ERAS[a.id].ramps ? { era: b.id, dir: "dawn" as const } : ERAS[a.id].ramps && !ERAS[b.id].ramps ? { era: a.id, dir: "dusk" as const } : null;
  return (
    <>
      {ramp && (
        <div
          aria-hidden="true"
          className="pk-next__ramp"
          data-ramp={ramp.dir}
          data-ramp-era={ramp.era}
          style={
            {
              background: corridorGradient(ERAS[ramp.era].ramps![ramp.dir], ramp.dir),
              "--pk-ramp-from": ERAS[a.id].tint,
              "--pk-ramp-to": ERAS[b.id].tint,
            } as CSSProperties
          }
        />
      )}
      <section
        data-era={b.id}
        data-light={b.light ? "" : undefined}
        aria-label={wraps ? work.panel.start : work.panel.next}
        className="pk-era pk-next"
        style={{ "--pk-era-ground": ERAS[b.id].tint } as CSSProperties}
      >
        <TransitionLink href={`/work/${to.slug}`} slug={to.slug} ret="next" className="pk-next__link shell">
          <span className="pk-next__meta label-mono">
            <span className="pk-next__label">{wraps ? work.panel.start : work.panel.next}</span>
            <span>
              · {work.eras.meta} <b>{pad(b.n)}</b> / {pad(career.chapters.length)} · {b.name}
            </span>
          </span>
          <span className="pk-next__title">
            {to.title}
            <ArrowRight className="pk-next__arrow pk-arrow" />
          </span>
        </TransitionLink>
      </section>
    </>
  );
}
