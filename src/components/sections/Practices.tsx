import { site } from "@/content/site";
import { pad, SectionLabel } from "../SectionLabel";

export function Practices() {
  const { practices } = site;
  return (
    <section id={practices.id} aria-labelledby="practices-title" className="border-t border-hairline">
      <div className="shell section-y">
        <SectionLabel meta={practices} />
        <h2
          id="practices-title"
          className="mb-6 max-w-[16ch] font-display text-section font-[740] text-balance [font-stretch:114%]"
        >
          {practices.title}
        </h2>
        <p className="mb-[clamp(48px,6vw,88px)] max-w-[64ch] text-[19px] leading-[1.5] text-pretty text-ink-soft">
          {practices.intro}
        </p>
        <ol className="grid grid-cols-[repeat(auto-fit,minmax(min(320px,100%),1fr))] gap-x-10 gap-y-10">
          {practices.items.map((item, i) => (
            <li key={item.id} className="reveal border-t border-line/14 pt-[22px]">
              <span className="mb-3.5 block font-mono text-[12px] tracking-[0.08em] text-accent">{pad(i + 1)}</span>
              <h3 className="font-display text-[22px] leading-[1.15] font-bold text-balance [font-stretch:110%]">
                {item.title}
              </h3>
              <p className="mt-3.5 text-[16px] leading-[1.55] text-pretty text-ink-soft">{item.body}</p>
              <p className="mt-4 text-[15px] leading-[1.5] text-pretty text-ink-quiet">
                <span className="label-mono mr-2 text-muted">{practices.notWhenLabel}</span>
                {item.notWhen}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
