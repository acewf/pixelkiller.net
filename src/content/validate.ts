import { isCraftFactKey } from "./facts";
import { CENTRE, hollowCells, type Cell, type When } from "./career";
import type { SiteContent } from "./site";

const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const PHONE = /\+?[0-9][0-9 ()-]{8,}[0-9]/;
const ALLOWED_EMAIL = "contact@pixelkiller.net";
const MARKERS = ["[" + "confirm", "[" + "ships-with-delivery"];

const key = (c: Cell) => c.join(",");
const stamp = (w: When) => w.year * 12 + (w.month ?? 1);

function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const v of value) strings(v, out);
  else if (value && typeof value === "object") for (const v of Object.values(value)) strings(v, out);
  return out;
}

/** Build-time guard for the content model. Throws on the first broken invariant. */
export function assertContent(site: SiteContent): void {
  const { career } = site;
  const fail = (msg: string): never => {
    throw new Error(`[content] ${msg}`);
  };

  const roleIds = new Set(career.roles.map((r) => r.id));
  const slugs = new Set<string>();
  const cells = new Set<string>();

  for (const p of career.projects) {
    if (!roleIds.has(p.role)) fail(`project "${p.slug}" has unknown role "${p.role}"`);
    if (!KEBAB.test(p.slug)) fail(`project slug "${p.slug}" is not kebab-case`);
    if (slugs.has(p.slug)) fail(`duplicate project slug "${p.slug}"`);
    slugs.add(p.slug);

    if (p.cell.length !== 3 || p.cell.some((a) => ![0, 1, 2].includes(a))) {
      fail(`project "${p.slug}" has cell [${p.cell}] outside 0..2`);
    }
    if (key(p.cell) === key(CENTRE)) fail(`project "${p.slug}" sits on the centre cell`);
    if (cells.has(key(p.cell))) fail(`project "${p.slug}" shares cell [${p.cell}] with another project`);
    cells.add(key(p.cell));

    const era = [...career.eras].sort((a, b) => b.fromYear - a.fromYear).find((e) => e.fromYear <= p.start.year);
    if (!era) fail(`project "${p.slug}" starts in ${p.start.year}, before every era`);
    else if (era.layer !== p.cell[1]) {
      fail(`project "${p.slug}" is in layer ${p.cell[1]} but its start year ${p.start.year} belongs to layer ${era.layer}`);
    }
  }

  // Face-connectivity of the project cells.
  const [first] = career.projects;
  if (first) {
    const seen = new Set([key(first.cell)]);
    const queue: Cell[] = [first.cell];
    while (queue.length) {
      const [x, y, z] = queue.pop()!;
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const n = [x + dx, y + dy, z + dz];
        const k = n.join(",");
        if (cells.has(k) && !seen.has(k)) {
          seen.add(k);
          queue.push(n as unknown as Cell);
        }
      }
    }
    if (seen.size !== cells.size) {
      const lost = career.projects.filter((p) => !seen.has(key(p.cell))).map((p) => p.slug);
      fail(`project cells are not face-connected; disconnected: ${lost.join(", ")}`);
    }
  }

  if (career.projects.length + hollowCells(career).length !== 27) {
    fail("projects plus hollow cells must equal 27");
  }

  const sorted = (items: { start: When; end: When | null }[], what: string) => {
    for (let i = 1; i < items.length; i++) {
      const a = items[i - 1];
      const b = items[i];
      const aCur = a.end === null;
      const bCur = b.end === null;
      if (!aCur && bCur) fail(`${what} must list current entries first (entry ${i} is current after an ended one)`);
      if (aCur === bCur && stamp(a.start) < stamp(b.start)) fail(`${what} must be sorted newest start first (entry ${i})`);
    }
  };
  sorted(career.roles, "roles");
  sorted(career.projects, "projects");

  // Chapters: the nine eras of Work.
  const roleStart = new Map(career.roles.map((r) => [r.id, stamp(r.start)]));
  const home = new Map<string, string>();
  const chapterIds = new Set<string>();
  career.chapters.forEach((ch, i) => {
    if (!KEBAB.test(ch.id)) fail(`chapter id "${ch.id}" is not kebab-case`);
    if (chapterIds.has(ch.id)) fail(`duplicate chapter id "${ch.id}"`);
    chapterIds.add(ch.id);
    if (ch.n !== i + 1) fail(`chapter "${ch.id}" is number ${ch.n} but sits at position ${i + 1}`);
    if (ch.roles.length === 0) fail(`chapter "${ch.id}" has no main role`);
    if (!ch.title.includes(ch.accent)) fail(`chapter "${ch.id}" accent "${ch.accent}" is not part of its title`);
    for (const role of [...ch.roles, ...ch.also]) {
      if (!roleIds.has(role)) fail(`chapter "${ch.id}" has unknown role "${role}"`);
      const other = home.get(role);
      if (other) fail(`role "${role}" is in two chapters ("${other}" and "${ch.id}")`);
      home.set(role, ch.id);
    }
    if (!career.projects.some((p) => p.role === ch.roles[0])) fail(`chapter "${ch.id}" has no project`);
    const prev = career.chapters[i - 1];
    if (prev && roleStart.get(prev.roles[0])! < roleStart.get(ch.roles[0])!) {
      fail(`chapters must be sorted newest first ("${ch.id}" starts after "${prev.id}")`);
    }
  });
  for (const r of career.roles) if (!home.has(r.id)) fail(`role "${r.id}" is in no chapter`);
  const mains = new Set(career.chapters.map((ch) => ch.roles[0]));
  for (const p of career.projects) {
    if (!mains.has(p.role)) fail(`project "${p.slug}" belongs to role "${p.role}", which is no chapter's main role`);
  }

  const { items } = site.craft;
  if (items.length < 3 || items.length > 6) fail(`craft needs 3 to 6 items, found ${items.length}`);
  const craftIds = new Set<string>();
  for (const item of items) {
    if (craftIds.has(item.id)) fail(`duplicate craft id "${item.id}"`);
    craftIds.add(item.id);
    if (strings(item.demo).some((text) => text.trim() === "")) fail(`craft item "${item.id}" has an empty demo string`);
    for (const text of strings(item)) {
      for (const [, token] of text.matchAll(/\{([^{}]*)\}/g)) {
        if (!isCraftFactKey(token)) fail(`craft item "${item.id}" uses unknown token "{${token}}"`);
      }
    }
  }

  const all = strings(site);
  for (const s of all) {
    for (const m of s.match(EMAIL) ?? []) {
      if (m !== ALLOWED_EMAIL) fail(`unexpected email address "${m}"`);
    }
    if (PHONE.test(s)) fail(`string looks like a phone number: "${s}"`);
  }

  if (process.env.NODE_ENV === "production") {
    for (const s of all) {
      for (const m of MARKERS) if (s.includes(m)) fail(`unconfirmed copy in a production build: "${s.slice(0, 80)}"`);
    }
  }
}
