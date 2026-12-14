import { BUDGETS, fillBudget } from "@/content/budgets";
import type { ChapterId } from "@/content/career";
import { site } from "@/content/site";
import type { CSSProperties } from "react";
import { pad, SectionLabel } from "../SectionLabel";

/**
 * The cards' colours: era swatches (`data-swatch`) in a fixed cycle, decorative only (no practice belongs to an era).
 * Each marker is at least 5.5:1 on the Signal ground (practices.test.ts), so the card's number can wear it too. The two
 * reds, Square Enix's (4.6:1) and Gamesys's (4.6:1), and Novabase's blue sit out.
 */
export const PRACTICE_CYCLE: ChapterId[] = ["undrd", "ledger", "nutri-ventures", "mobbit", "leo-burnett", "pkage"];

/** A practice's 3 x 3 mark: the cells it lights, row by row; each lit cell carries its turn (`--n`) to light in. */
function Glyph({ lit }: { lit: number[] }) {
  return (
    <span aria-hidden="true" className="pk-glyph">
      {Array.from({ length: 9 }, (_, i) => {
        const n = lit.indexOf(i);
        return <i key={i} data-on={n < 0 ? undefined : ""} style={n < 0 ? undefined : ({ "--n": n } as CSSProperties)} />;
      })}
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
              <li
                key={item.id}
                id={`practice-${item.id}`}
                data-wide={last ? "" : undefined}
                data-swatch={PRACTICE_CYCLE[i % PRACTICE_CYCLE.length]}
                className="reveal pk-practice"
                style={{ "--i": i % 3 } as CSSProperties}
              >
                <div className="pk-practice__text">
                  <span className="pk-practice__mark">
                    <Glyph lit={item.glyph} />
                    {pad(i + 1)}
                  </span>
                  <h3 className="font-display text-[25px] leading-[1.12] font-[740] tracking-[-0.01em] text-balance [font-stretch:112%]">
                    {item.title}
                  </h3>
                  <p className="mt-4 mb-6 text-[15px] leading-[24px] text-pretty text-ink-soft">{item.body}</p>
                  <p className="pk-practice__not text-[15px] leading-[24px] text-pretty text-ink-quiet">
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
                            {b.actual && (
                              <dd className="pk-budget__actual">
                                <span
                                  aria-hidden="true"
                                  className="pk-budget__bar"
                                  style={{ "--share": b.actual.share } as CSSProperties}
                                />
                                {budgets.actualLabel} {b.actual.value}
                                {b.unit && ` ${b.unit}`}
                              </dd>
                            )}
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
