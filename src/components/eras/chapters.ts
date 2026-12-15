/** What the era components read from a chapter: its roles, its projects and its years, all from career.ts. */
import type { Chapter, Project, Role } from "@/content/career";
import { site } from "@/content/site";

const { career, roles: rolesCopy } = site;
const roleById = new Map(career.roles.map((r) => [r.id, r]));

export const mainRole = (ch: Chapter): Role => roleById.get(ch.roles[0])!;
export const alsoRoles = (ch: Chapter): Role[] => ch.also.map((id) => roleById.get(id)!);
export const chapterProjects = (ch: Chapter): Project[] => career.projects.filter((p) => p.role === ch.roles[0]);

/** `2015 – 2018`, or `2026 – Now`: the main role's years. */
export function chapterYears(ch: Chapter): string {
  const r = mainRole(ch);
  return `${r.start.year} – ${r.end ? r.end.year : rolesCopy.present}`;
}

/** The era a project belongs to: the chapter whose main role it was made in. */
export const projectChapter = (p: Project): Chapter => career.chapters.find((ch) => ch.roles[0] === p.role)!;

/** The one displayed number for a project: its era's number and its place within the era, `06.1`. Eras are the only top-level numbering. */
export function projectLabel(slug: string): string {
  const p = career.projects.find((q) => q.slug === slug)!;
  const ch = projectChapter(p);
  return `${String(ch.n).padStart(2, "0")}.${chapterProjects(ch).findIndex((q) => q.slug === slug) + 1}`;
}

/** Every project in Work's order (era by era, newest first). */
export const workOrder: readonly Project[] = career.chapters.flatMap((ch) => chapterProjects(ch));

/** The project after this one in Work's order; the last leads back to the first. */
export function nextProject(p: Project): Project {
  const i = workOrder.findIndex((q) => q.slug === p.slug);
  return workOrder[(i + 1) % workOrder.length];
}
