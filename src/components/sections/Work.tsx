import { Fragment } from "react";
import { site } from "@/content/site";
import { EraCorridor } from "../eras/EraCorridor";
import { EraList } from "../eras/EraList";
import { EraRail } from "../eras/EraRail";
import { EraSection } from "../eras/EraSection";
import { SectionLabel } from "../SectionLabel";

/**
 * Work, told in nine eras, newest first: the section heading and the era list, then each era's section
 * with a corridor after it, and the rail. Every tier renders the same DOM; the era stage (#30) draws
 * under it where WebGL runs.
 */
export function Work() {
  const { work, career } = site;
  const { chapters } = career;
  return (
    <section id={work.id} aria-labelledby="work-title">
      <div className="shell section-y">
        <SectionLabel meta={work} />
        <h2
          id="work-title"
          className="mb-6 max-w-[16ch] font-display text-section font-[740] text-balance [font-stretch:114%]"
        >
          {work.title}
        </h2>
        <p className="max-w-[60ch] text-[19px] leading-[1.5] text-pretty text-ink-soft">
          {work.intro.replace("{n}", String(career.projects.length))}
        </p>
        <EraList />
      </div>
      {chapters.map((ch, i) => (
        <Fragment key={ch.id}>
          <EraSection ch={ch} />
          <EraCorridor from={ch} to={chapters[i + 1] ?? null} />
        </Fragment>
      ))}
      <EraRail />
    </section>
  );
}
