import type { Project } from "@/content/career";
import { site } from "@/content/site";
import { ERAS } from "@/theme/eras";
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
          className="pk-next__ramp relative h-[clamp(120px,22svh,240px)]"
          data-ramp={ramp.dir}
          data-ramp-era={ramp.era}
        >
          <i className="pk-next__edge absolute inset-x-0 top-0 h-[14%]" data-edge="top" data-swatch={a.id} />
          <i className="pk-next__edge absolute inset-x-0 bottom-0 h-[14%]" data-edge="bottom" data-swatch={b.id} />
        </div>
      )}
      <section
        data-era={b.id}
        data-swatch={b.id}
        data-light={b.light ? "" : undefined}
        aria-label={wraps ? work.panel.start : work.panel.next}
        className="pk-era pk-next relative text-ink"
      >
        <TransitionLink href={`/work/${to.slug}`} slug={to.slug} ret="next" className="pk-next__link shell grid gap-4 py-[clamp(56px,8vw,112px)]">
          <span className="pk-next__meta label-mono flex flex-wrap gap-x-[0.6em] gap-y-0 text-muted">
            <span className="font-normal text-accent">{wraps ? work.panel.start : work.panel.next}</span>
            <span>
              · {work.eras.meta} <b>{pad(b.n)}</b> / {pad(career.chapters.length)} · {b.name}
            </span>
          </span>
          <span className="font-display text-[clamp(40px,6.6vw,96px)] leading-[0.95] font-[780] font-stretch-118% tracking-[-0.03em] text-balance">
            {to.title}
            {/* The arrow rides the title's last line. */}
            <ArrowRight className="pk-next__arrow pk-arrow block ml-[0.25em] size-[0.62em] align-[-0.02em] motion-safe:transition-[translate] motion-safe:duration-(--pk-dur-3) motion-safe:ease-(--pk-ease-snap)" />
          </span>
        </TransitionLink>
      </section>
    </>
  );
}
