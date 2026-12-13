import { formatRange } from "@/content/format";
import { site } from "@/content/site";
import { TransitionLink } from "../nav/TransitionLink";
import { pad, SectionLabel } from "../SectionLabel";
import { ProjectFacts } from "./ProjectFacts";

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
              <li key={p.slug} id={`project-${p.slug}`} className="pk-row scroll-mt-24 border-t border-line/16 pt-[22px]">
                <article className="reveal" aria-labelledby={`project-${p.slug}-title`}>
                  <p className="label-mono mb-3.5 text-muted">
                    <i aria-hidden="true" className="pk-sq" />
                    <span className="text-accent">{pad(i + 1)}</span> · {role.org} ·{" "}
                    {formatRange(p.start, p.end, months, roles.present)}
                  </p>
                  <h3
                    id={`project-${p.slug}-title`}
                    className="pk-row-title font-display text-row font-bold text-balance [font-stretch:112%]"
                  >
                    <TransitionLink href={`/work/${p.slug}`} slug={p.slug} ret="row" className="block">
                      {p.title}
                    </TransitionLink>
                  </h3>
                  <ProjectFacts project={p} />
                </article>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
