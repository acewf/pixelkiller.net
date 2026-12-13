import { fillFacts } from "@/content/facts";
import { site } from "@/content/site";
import { ArrowUpRight } from "../icons";
import { SectionLabel } from "../SectionLabel";

/** A teardown of this page: one specimen per row, the figure large on the left, the explanation on the right. */
export function Craft() {
  const { craft } = site;
  return (
    <section id={craft.id} aria-labelledby="craft-title">
      <div className="shell section-y">
        <SectionLabel meta={craft} />
        <h2
          id="craft-title"
          className="mb-6 max-w-[16ch] font-display text-section font-[740] text-balance [font-stretch:114%]"
        >
          {craft.title}
        </h2>
        <p className="mb-[clamp(48px,6vw,88px)] max-w-[60ch] text-[19px] leading-[1.5] text-pretty text-ink-soft">
          {craft.intro}
        </p>
        <ul className="border-b border-line/14">
          {craft.items.map((item) => (
            <li
              key={item.id}
              id={`craft-${item.id}`}
              className="reveal grid gap-x-12 gap-y-5 border-t border-line/14 py-9 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:py-12"
            >
              <p className="font-mono text-[clamp(26px,3.6vw,52px)] leading-[1.05] font-medium tracking-[-0.03em] text-accent [overflow-wrap:anywhere] text-balance">
                {fillFacts(item.figure)}
              </p>
              <div className="max-w-[62ch]">
                <h3 className="font-display text-[22px] leading-[1.15] font-bold text-balance [font-stretch:110%]">
                  {fillFacts(item.title)}
                </h3>
                <p className="mt-3.5 text-[16px] leading-[1.55] text-pretty text-ink-soft">{fillFacts(item.body)}</p>
                {item.try && (
                  <p className="mt-4 text-[15px] leading-[1.5] text-pretty text-ink-quiet">
                    <span className="label-mono mr-2 text-accent">{craft.tryLabel}</span>
                    {item.try}
                  </p>
                )}
                {item.link && (
                  <a
                    href={item.link.href}
                    data-event={item.link.event}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="pk-link mt-3 inline-flex min-h-11 items-center gap-2 font-mono text-[13px] tracking-[0.08em] text-ink uppercase"
                  >
                    {item.link.label}
                    <span className="sr-only"> {site.newTab}</span>
                    <ArrowUpRight className="pk-arrow pk-arrow--ne size-3.5" />
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
