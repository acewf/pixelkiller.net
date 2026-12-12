import { site } from "@/content/site";
import { pad, SectionLabel } from "../SectionLabel";

export function Craft() {
  const { craft } = site;
  return (
    <section id={craft.id} aria-labelledby="craft-title" className="border-t border-hairline">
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
        <ol className="grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-x-10 gap-y-8">
          {craft.items.map((item, i) => (
            <li key={item.title} className="reveal border-t border-line/14 pt-[22px]">
              <span className="mb-3.5 block font-mono text-[12px] tracking-[0.08em] text-accent">{pad(i + 1)}</span>
              <h3 className="font-display text-[22px] leading-[1.15] font-bold text-balance [font-stretch:110%]">
                {item.title}
              </h3>
              <p className="mt-3.5 text-[16px] leading-[1.55] text-pretty text-ink-soft">{item.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
