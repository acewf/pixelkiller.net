import type { CSSProperties } from "react";
import { CELL_COUNT, CENTRE, type Project } from "@/content/career";
import { site } from "@/content/site";
import { EraStage } from "../scene/EraStage";
import { pad } from "../SectionLabel";
import { projectChapter } from "./chapters";
import { EraToy } from "./EraToy";
import { eraPlate } from "./plates";
import { fill } from "./toys/logic";

const AXES = [0, 1, 2] as const;

/**
 * A project's era, docked beside its panel: the era stage drawing that era alone at its peak build where WebGL runs
 * (EraStage with `era`), over the era's plate, which is the scene itself in the css tier and wherever the stage is off or
 * has not drawn yet. Under it, the project's cell on its layer of the plan, lit in the era's accent, and the era's toy
 * where it has one, which plays on the stage as it does in Work. The scene and the plan are decorative (aria-hidden);
 * the toy is a button.
 */
export function EraDock({ project }: { project: Project }) {
  const ch = projectChapter(project);
  const { career, work } = site;
  const [cx, layer, cz] = project.cell;
  const taken = new Set(career.projects.filter((p) => p.cell[1] === layer).map((p) => `${p.cell[0]},${p.cell[2]}`));
  const era = career.eras.find((e) => e.layer === layer);
  const index = layer * 9 + cz * 3 + cx;
  return (
    <div className="pk-dock">
      <div className="pk-dock__scene relative h-[60svh] min-h-[320px] overflow-hidden max-wide:-mx-(--pk-shell-pad) max-wide:h-[46svh] max-wide:min-h-[280px]">
        <div className="pk-dock__plate absolute inset-0 grid place-items-center p-[6%] text-ink" aria-hidden="true">
          {eraPlate(ch.id)}
        </div>
        <EraStage era={ch.id} />
      </div>
      <div className="pk-dock__under flex flex-col items-start">
        <p className="label-mono mt-[18px] inline-flex items-center gap-3 text-muted">
          <span className="pk-dock__plan grid grid-cols-[repeat(3,9px)] gap-0.5" aria-hidden="true">
            {AXES.flatMap((z) =>
              AXES.map((x) => {
                const state =
                  x === cx && z === cz ? "lit" : taken.has(`${x},${z}`) ? "solid" : `${x},${layer},${z}` === CENTRE.join(",") ? "none" : "hollow";
                return <i key={`${x},${z}`} data-cell={state} style={{ "--x": x, "--z": z } as CSSProperties} />;
              }),
            )}
          </span>
          <span>
            {fill(work.panel.cell, { n: pad(index + 1), total: CELL_COUNT })}
            {era && <> · {work.panel.layer} {era.range}</>}
          </span>
        </p>
        <EraToy era={ch.id} />
      </div>
    </div>
  );
}
