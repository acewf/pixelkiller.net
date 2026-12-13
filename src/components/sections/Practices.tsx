import { BUDGETS, fillBudget } from "@/content/budgets";
import { site } from "@/content/site";
import { pad, SectionLabel } from "../SectionLabel";

/** A practice's 3 x 3 mark: the cells it lights, row by row. Decorative. */
function Glyph({ lit }: { lit: number[] }) {
  return (
    <span aria-hidden="true" className="pk-glyph">
      {Array.from({ length: 9 }, (_, i) => (
        <i key={i} data-on={lit.includes(i) ? "" : undefined} />
      ))}
    </span>
  );
}

/**
 * The rules, one card each. The last one, "Budgets, not hopes", spans the row and prints this site's real budgets
 * (src/content/budgets.ts), each with the file or document that holds it.
 */
export function Practices() {
  const { practices } = site;
  const { budgets } = practices;
  return (
    <section id={practices.id} aria-labelledby="practices-title">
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
        <ol className="pk-practices">
          {practices.items.map((item, i) => {
            const last = i === practices.items.length - 1;
            return (
              <li key={item.id} id={`practice-${item.id}`} data-wide={last ? "" : undefined} className="reveal pk-practice">
                <div className="pk-practice__text">
                  <span className="mb-3.5 flex items-center gap-3 font-mono text-[12px] tracking-[0.08em] text-accent">
                    <Glyph lit={item.glyph} />
                    {pad(i + 1)}
                  </span>
                  <h3 className="font-display text-[22px] leading-[1.15] font-bold text-balance [font-stretch:110%]">
                    {item.title}
                  </h3>
                  <p className="mt-3.5 text-[15px] leading-[24px] text-pretty text-ink-soft">{item.body}</p>
                  <p className="pk-practice__not mt-5 text-[15px] leading-[24px] text-pretty text-ink-quiet">
                    <span className="label-mono mr-2 text-accent">{practices.notWhenLabel}</span>
                    {item.notWhen}
                  </p>
                </div>
                {last && (
                  <div className="pk-budgets">
                    <h4 className="label-mono mb-4 text-muted">{budgets.label}</h4>
                    <dl>
                      {budgets.rows.map((row) => {
                        const b = BUDGETS[row.id];
                        return (
                          <div key={row.id} className="pk-budget">
                            <dt className="pk-budget__label">
                              {fillBudget(row.label)}
                              <span className="pk-budget__source">
                                <span className="sr-only">. {budgets.sourceLabel}: </span>
                                {b.source}
                              </span>
                            </dt>
                            <dd className="pk-budget__figure">
                              {b.value}
                              {b.unit && <small> {b.unit}</small>}
                            </dd>
                          </div>
                        );
                      })}
                    </dl>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
