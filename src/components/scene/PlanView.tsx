import type { CSSProperties } from "react";
import { site } from "@/content/site";
import { CENTRE } from "@/content/career";
import { rgbToCss } from "@/theme/eras";
import { cellColours } from "@/webgl/scene/cellColours";
import { TransitionLink } from "../nav/TransitionLink";
import { projectNumbers } from "../eras/chapters";
import { fill } from "../eras/toys/logic";

const AXES = [0, 1, 2] as const;
const colours = cellColours();

/**
 * The cube as three small floor plans, one per era layer (newest on the left),
 * z running down the page so the face nearest the camera is the bottom row.
 * Each project's cell is a link to its panel (/work/<slug>); the scene highlights the same
 * cell when one is hovered or focused (data-plan-cell, see CubeStage), and the
 * plan lights up when the cube's cell is hovered. A project's square carries its
 * era's colour, as its cell in the cube and its strip of the plan do. It is the keyboard and
 * screen-reader way into the cube, and the only way into it in the css tier.
 */
export function PlanView() {
  const { hero, career } = site;
  const byCell = new Map(career.projects.map((p) => [p.cell.join(","), p]));
  const layers = [...career.eras].sort((a, b) => b.layer - a.layer);
  return (
    <nav aria-label={hero.plan.label} data-hero-safe className="pk-plan fade-in animate-[pk-fade_var(--pk-dur-5)_var(--pk-ease-out)_calc(var(--pk-stagger-line)*5)_both]">
      <ol className="pk-plan__layers">
        {layers.map((era) => (
          <li key={era.id} className="pk-plan__layer">
            <span className="pk-plan__era">{era.range}</span>
            <ul className="pk-plan__grid">
              {AXES.flatMap((z) =>
                AXES.map((x) => {
                  const key = `${x},${era.layer},${z}`;
                  const project = byCell.get(key);
                  const index = era.layer * 9 + z * 3 + x;
                  const c = colours[index];
                  if (project) {
                    return (
                      <li key={key}>
                        <TransitionLink
                          href={`/work/${project.slug}`}
                          slug={project.slug}
                          ret="plan"
                          data-plan-cell={index}
                          aria-label={fill(hero.plan.cellLabel, {
                            title: project.title,
                            year: project.start.year,
                            n: projectNumbers.get(project.slug) ?? 0,
                            total: career.projects.length,
                          })}
                          className="pk-plan__cell pk-plan__cell--project"
                          style={c ? ({ "--c": rgbToCss(c) } as CSSProperties) : undefined}
                        />
                      </li>
                    );
                  }
                  const reserved = key === CENTRE.join(",");
                  return (
                    <li key={key} aria-hidden="true">
                      <span
                        data-plan-cell={reserved ? undefined : index}
                        className={`pk-plan__cell ${reserved ? "pk-plan__cell--reserved" : "pk-plan__cell--hollow"}`}
                      />
                    </li>
                  );
                }),
              )}
            </ul>
          </li>
        ))}
      </ol>
    </nav>
  );
}
