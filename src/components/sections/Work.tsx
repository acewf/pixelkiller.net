import { Fragment } from "react";
import { tier } from "next/root-params";
import { site } from "@/content/site";
import { EraStage } from "../scene/EraStage";
import { EraCorridor } from "../eras/EraCorridor";
import { EraList } from "../eras/EraList";
import { EraRail } from "../eras/EraRail";
import { EraSection } from "../eras/EraSection";
import { GridPlane } from "../eras/plates/GridPlane";
import { eraPlate } from "../eras/plates";
import { PlanPlate } from "../eras/plates/PlanPlate";
import { SectionLabel } from "../SectionLabel";

/**
 * Work, told in nine eras, newest first: the section heading and the era list, then each era's section
 * with a corridor after it, and the rail. Where WebGL runs the era stage draws under it (its canvas and the
 * props layer come first); the css tier (read from the root param, so its HTML alone carries them) gets the
 * grid plane and each built era's plate instead.
 */
export async function Work() {
  const { work, career } = site;
  const { chapters } = career;
  const css = (await tier()) === "css";
  return (
    <section id={work.id} aria-labelledby="work-title" className="relative">
      <EraStage />
      {css && <GridPlane />}
      <div className="shell section-y relative">
        {css && (
          <div
            className="pk-plate pointer-events-none text-ink max-wide:hidden max-wide:w-[min(78vw,360px,calc(var(--pk-era-slot)*0.9))] wide:absolute wide:top-1/2 wide:right-[max(4vw,32px)] wide:w-[min(26vw,360px)] wide:translate-y-[-50%]"
            aria-hidden="true"
          >
            <PlanPlate />
          </div>
        )}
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
          <EraSection ch={ch} plate={css ? eraPlate(ch.id) : undefined} />
          <EraCorridor from={ch} to={chapters[i + 1] ?? null} />
        </Fragment>
      ))}
      {/* Below 900 px the plan folds back into the cube here, before Roles (eras/fold's close). */}
      <div className="pk-slot pk-slot--close hidden max-wide:grid max-wide:place-items-center max-wide:pointer-events-none max-wide:h-(--pk-hero-slot) max-wide:my-[24px]" data-slot="close" aria-hidden="true" />
      <EraRail />
    </section>
  );
}
