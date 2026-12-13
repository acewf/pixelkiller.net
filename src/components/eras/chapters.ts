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

/** `2015 – 18`, the era list's short form. */
export function chapterYearsShort(ch: Chapter): string {
  const r = mainRole(ch);
  if (!r.end) return `${r.start.year} – ${rolesCopy.present}`;
  return `${r.start.year} – ${String(r.end.year).slice(-2)}`;
}

/** Each project's number across the whole of Work, 01 to 12, in era order. */
export const projectNumbers: ReadonlyMap<string, number> = new Map(
  career.chapters.flatMap((ch) => chapterProjects(ch)).map((p, i) => [p.slug, i + 1]),
);

/** The era a project belongs to: the chapter whose main role it was made in. */
export const projectChapter = (p: Project): Chapter => career.chapters.find((ch) => ch.roles[0] === p.role)!;

/** Every project in Work's order (era by era, newest first). */
export const workOrder: readonly Project[] = career.chapters.flatMap((ch) => chapterProjects(ch));

/** The project after this one in Work's order; the last leads back to the first. */
export function nextProject(p: Project): Project {
  const i = workOrder.findIndex((q) => q.slug === p.slug);
  return workOrder[(i + 1) % workOrder.length];
}
