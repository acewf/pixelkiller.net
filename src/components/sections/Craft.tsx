import { fillFacts } from "@/content/facts";
import { site } from "@/content/site";
import { ArrowUpRight } from "../icons";
import { SectionLabel } from "../SectionLabel";
import { CraftEnhancer } from "./craft/CraftEnhancer";
import { CraftFigure, stillIsDone } from "./craft/Figures";

/**
 * A teardown of this page: one specimen per row. On the left the number and a live figure that does the trick;
 * on the right the explanation and the button that runs the figure.
 */
export function Craft() {
  const { craft } = site;
  return (
    <section id={craft.id} aria-labelledby="craft-title">
      <div className="shell pt-[clamp(88px,10vw,152px)] pb-[clamp(56px,7.8vw,120px)]">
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
              className="reveal grid gap-x-12 gap-y-7 border-t border-line/14 py-9 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] md:py-12"
            >
              <div className="flex flex-col gap-6 md:gap-8">
                <p className="font-mono text-[clamp(26px,3.6vw,52px)] leading-[1.05] font-medium tracking-[-0.03em] text-accent [overflow-wrap:anywhere] text-balance">
                  {fillFacts(item.figure)}
                </p>
                <CraftFigure item={item} />
              </div>
              <div className="max-w-[62ch]">
                <h3 className="font-display text-[22px] leading-[1.15] font-bold text-balance [font-stretch:110%]">
                  {fillFacts(item.title)}
                </h3>
                <p className="mt-3.5 text-[16px] leading-[1.55] text-pretty text-ink-soft">{fillFacts(item.body)}</p>
                <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-3">
                  {/* Enabled by the figures' script (until then it looks the same, it just does not take the press); the label is the figure's state (its alternative where it toggles). */}
                  <button
                    type="button"
                    className="pk-try inline-flex min-h-[44px] cursor-pointer items-center gap-[12px] border border-accent px-[16px] py-0 font-mono text-[12px] leading-none font-medium tracking-[0.08em] text-accent uppercase disabled:cursor-default"
                    aria-controls={`craft-fig-${item.id}`}
                    data-label={fillFacts(item.demo.label)}
                    data-alt={item.demo.alt && fillFacts(item.demo.alt)}
                    disabled
                  >
                    <span className="border-r border-r-current pr-[12px]">{craft.tryLabel}</span>
                    <span data-try-label>
                      {fillFacts(item.demo.alt && stillIsDone(item) ? item.demo.alt : item.demo.label)}
                    </span>
                  </button>
                  {item.link && (
                    <a
                      href={item.link.href}
                      data-event={item.link.event}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="pk-link inline-flex min-h-11 items-center gap-2 font-mono text-[13px] tracking-[0.08em] text-ink uppercase"
                    >
                      {item.link.label}
                      <span className="sr-only"> {site.newTab}</span>
                      <ArrowUpRight className="pk-arrow pk-arrow--ne block size-3.5 motion-safe:transition-[translate] motion-safe:duration-(--pk-dur-3) motion-safe:ease-(--pk-ease-snap)" />
                    </a>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <CraftEnhancer id={craft.id} />
    </section>
  );
}
