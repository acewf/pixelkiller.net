import { describe, expect, it } from "vitest";
import { site } from "@/content/site";
import { chapterProjects, projectLabel } from "./chapters";

const { chapters, projects } = site.career;

describe("projectLabel", () => {
  it("is the era's number and the project's 1-based place in that era", () => {
    for (const ch of chapters) {
      chapterProjects(ch).forEach((p, i) => expect(projectLabel(p.slug)).toBe(`${String(ch.n).padStart(2, "0")}.${i + 1}`));
    }
  });

  it("gives every project a distinct label", () => {
    expect(new Set(projects.map((p) => projectLabel(p.slug))).size).toBe(projects.length);
  });
});
