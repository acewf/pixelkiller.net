import { formatRange } from "@/content/format";
import { site } from "@/content/site";
import { ArrowUpRight } from "../icons";
import { pad, SectionLabel } from "../SectionLabel";

export function Work() {
  const { work, roles, career, months } = site;
  const roleById = new Map(career.roles.map((r) => [r.id, r]));
  return (
    <section id={work.id} aria-labelledby="work-title">
      <div className="shell section-y">
        <SectionLabel meta={work} />
        <h2
          id="work-title"
          className="mb-6 max-w-[16ch] font-display text-section font-[740] text-balance [font-stretch:114%]"
        >
          {work.title}
        </h2>
        <p className="mb-[clamp(48px,6vw,88px)] max-w-[60ch] text-[19px] leading-[1.5] text-pretty text-ink-soft">
          {work.intro.replace("{n}", String(career.projects.length))}
        </p>
        <ol className="grid gap-y-14">
          {career.projects.map((p, i) => {
            const role = roleById.get(p.role)!;
            return (
              <li key={p.slug} id={`project-${p.slug}`} className="reveal pk-row scroll-mt-24 border-t border-line/16 pt-[22px]">
                <article aria-labelledby={`project-${p.slug}-title`}>
                  <p className="label-mono mb-3.5 text-muted">
                    <i aria-hidden="true" className="pk-sq" />
                    <span className="text-accent">{pad(i + 1)}</span> · {role.org} ·{" "}
                    {formatRange(p.start, p.end, months, roles.present)}
                  </p>
                  <h3
                    id={`project-${p.slug}-title`}
                    className="pk-row-title font-display text-row font-bold text-balance [font-stretch:112%]"
                  >
                    {p.title}
                  </h3>
                  <p className="mt-3.5 max-w-[60ch] text-[19px] leading-[1.5] text-pretty text-ink">{p.what}</p>
                  <dl className="mt-6 grid gap-x-10 gap-y-5 text-[16px] leading-[1.55] text-ink-soft min-[900px]:grid-cols-[120px_1fr]">
                    <dt className="label-mono text-muted">{work.labels.why}</dt>
                    <dd className="max-w-[64ch]">{p.why}</dd>
                    <dt className="label-mono text-muted">{work.labels.how}</dt>
                    <dd className="max-w-[64ch]">
                      <ul className="grid gap-2">
                        {p.how.map((h) => (
                          <li key={h}>{h}</li>
                        ))}
                      </ul>
                    </dd>
                    <dt className="label-mono text-muted">{work.labels.stack}</dt>
                    <dd className="font-mono text-[13px] tracking-[0.04em]">{p.stack.join(" · ")}</dd>
                    {p.outcome && (
                      <>
                        <dt className="label-mono text-muted">{work.labels.outcome}</dt>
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
                      <ArrowUpRight className="pk-arrow pk-arrow--ne size-3.5" />
                    </a>
                  )}
                </article>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
