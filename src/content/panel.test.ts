import { describe, expect, it } from "vitest";
import { nextProject, projectChapter, workOrder } from "@/components/eras/chapters";
import { career } from "./career";
import { site } from "./site";

describe("project panel figures", () => {
  const figures = Object.entries(site.work.panel.figures) as [string, string][];

  it.each(figures)("%s: its figure is its outcome's own words", (slug, figure) => {
    const project = career.projects.find((p) => p.slug === slug);
    expect(project?.outcome, `${slug} has no outcome to draw a figure from`).toBeTruthy();
    const outcome = project!.outcome!.toLowerCase();
    // Every number and word of the figure is in the outcome: nothing is invented, only set large.
    for (const token of figure.toLowerCase().match(/[\w.]+/g) ?? []) expect(outcome, `${slug}: "${token}"`).toContain(token);
  });
});

describe("project order", () => {
  it("puts every project in an era", () => {
    for (const p of career.projects) expect(projectChapter(p)).toBeDefined();
    expect(workOrder).toHaveLength(career.projects.length);
  });

  it("leads each panel to the next project in Work's order, and the last back to the first", () => {
    const seen = new Set<string>();
    let p = workOrder[0];
    for (let i = 0; i < workOrder.length; i++) {
      seen.add(p.slug);
      expect(nextProject(p)).toBe(workOrder[(i + 1) % workOrder.length]);
      p = nextProject(p);
    }
    expect(seen.size).toBe(workOrder.length);
  });
});
