import { Fragment, type ReactNode } from "react";
import { tier } from "next/root-params";
import type { ChapterId } from "@/content/career";
import { site } from "@/content/site";
import { EraStage } from "../scene/EraStage";
import { EraCorridor } from "../eras/EraCorridor";
import { EraList } from "../eras/EraList";
import { EraRail } from "../eras/EraRail";
import { EraSection } from "../eras/EraSection";
import { GridPlane } from "../eras/plates/GridPlane";
import { GamesysPlate } from "../eras/plates/GamesysPlate";
import { LedgerPlate } from "../eras/plates/LedgerPlate";
import { LeoBurnettPlate } from "../eras/plates/LeoBurnettPlate";
import { MobbitPlate } from "../eras/plates/MobbitPlate";
import { NovabasePlate } from "../eras/plates/NovabasePlate";
import { NutriPlate } from "../eras/plates/NutriPlate";
import { PkagePlate } from "../eras/plates/PkagePlate";
import { PlanPlate } from "../eras/plates/PlanPlate";
import { SquareEnixPlate } from "../eras/plates/SquareEnixPlate";
import { UndrdPlate } from "../eras/plates/UndrdPlate";
import { SectionLabel } from "../SectionLabel";

/** The css tier's plates: each era's built state as one SVG, where the era stage does not run (the plain plan until an era has its own). */
const PLATES: Partial<Record<ChapterId, () => ReactNode>> = {
  undrd: () => <UndrdPlate />,
  ledger: () => <LedgerPlate />,
  "square-enix": () => <SquareEnixPlate />,
  gamesys: () => <GamesysPlate />,
  "nutri-ventures": () => <NutriPlate />,
  mobbit: () => <MobbitPlate />,
  "leo-burnett": () => <LeoBurnettPlate />,
  pkage: () => <PkagePlate />,
  novabase: () => <NovabasePlate />,
};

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
    <section id={work.id} aria-labelledby="work-title" className="pk-work">
      <EraStage />
      {css && <GridPlane />}
      <div className="shell section-y relative">
        {css && (
          <div className="pk-plate pk-plate--work" aria-hidden="true">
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
          <EraSection ch={ch} plate={css ? (PLATES[ch.id]?.() ?? <PlanPlate />) : undefined} />
          <EraCorridor from={ch} to={chapters[i + 1] ?? null} />
        </Fragment>
      ))}
      <EraRail />
    </section>
  );
}
