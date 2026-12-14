import { formatRange } from "@/content/format";
import type { Project } from "@/content/career";
import { site } from "@/content/site";
import { ArrowUpRight } from "../icons";

/** The role, the years and the facts of one project: shared by its Work row and its panel. */
export function ProjectFacts({ project: p }: { project: Project }) {
  const { work } = site;
  return (
    <>
      <p className="mt-3.5 max-w-[60ch] text-[19px] leading-[1.5] text-pretty text-ink">{p.what}</p>
      <dl className="mt-6 max-wide:mt-8 grid gap-x-10 gap-y-5 text-[16px] leading-[1.55] text-ink-soft max-wide:gap-y-0 min-[900px]:grid-cols-[120px_1fr]">
        <dt className="label-mono text-muted max-wide:mt-8 max-wide:mb-2 max-wide:first:mt-0">{work.labels.why}</dt>
        <dd className="max-w-[64ch]">{p.why}</dd>
        <dt className="label-mono text-muted max-wide:mt-8 max-wide:mb-2 max-wide:first:mt-0">{work.labels.how}</dt>
        <dd className="max-w-[64ch]">
          <ul className="grid gap-2">
            {p.how.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>
        </dd>
        <dt className="label-mono text-muted max-wide:mt-8 max-wide:mb-2 max-wide:first:mt-0">{work.labels.stack}</dt>
        <dd>
          {/* Items split by a hairline at their start, not a glyph at their end: wrapping can never leave a dangling dot. The list is pulled 13px
          left under a clipping wrapper, so the rule of a line's first item (it has no neighbour to divide from) is cut off. */}
          <div className="overflow-hidden">
            <ul className="-ml-[13px] flex flex-wrap gap-x-3 gap-y-1 font-mono text-[13px] tracking-[0.04em]">
              {p.stack.map((s) => (
                <li key={s} className="border-l border-line/24 pl-3">
                  {s}
                </li>
              ))}
            </ul>
          </div>
        </dd>
        {p.outcome && (
          <>
            <dt className="label-mono text-muted max-wide:mt-8 max-wide:mb-2 max-wide:first:mt-0">{work.labels.outcome}</dt>
            <dd className="max-w-[64ch] text-ink">{p.outcome}</dd>
          </>
        )}
      </dl>
      {p.link && (
        <a
          href={p.link.href}
          data-event={p.link.event}
          target="_blank"
          rel="noopener noreferrer"
          className="pk-link mt-6 inline-flex min-h-11 items-center gap-2 font-mono text-[13px] tracking-[0.08em] text-ink uppercase"
        >
          {p.link.label}
          <span className="sr-only"> {site.newTab}</span>
          <ArrowUpRight className="pk-arrow pk-arrow--ne block size-3.5 motion-safe:transition-[translate] motion-safe:duration-(--pk-dur-3) motion-safe:ease-(--pk-ease-snap)" />
        </a>
      )}
    </>
  );
}

/** `Ledger · Jul 2025 – May 2026`, the line above a project's title. */
export function projectMeta(p: Project): string {
  const { roles, career, months } = site;
  const role = career.roles.find((r) => r.id === p.role)!;
  return `${role.org} · ${formatRange(p.start, p.end, months, roles.present)}`;
}
