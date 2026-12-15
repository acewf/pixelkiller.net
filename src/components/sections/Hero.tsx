import { site } from "@/content/site";
import { rgbToCss } from "@/theme/eras";
import { cellColours } from "@/webgl/scene/cellColours";
import { ArrowRight } from "../icons";
import { CubeStage } from "../scene/CubeStage";
import { PlanView } from "../scene/PlanView";
import { ScoreCube } from "../scene/ScoreCube";

/**
 * The css tier's plan grid while it loads: the cube seen from above, nine columns, each flashing as it fills in the
 * era colour of its topmost project, or in ink with none (#28).
 */
const colours = cellColours();
const PLAN_SQUARES = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((column) => {
  const c = [18, 9, 0].map((layer) => colours[layer + column]).find(Boolean);
  return { column, style: { "--c": c ? rgbToCss(c) : "var(--pk-ink)" } as React.CSSProperties };
});

export function Hero() {
  const { hero } = site;
  return (
    <section
      id="top"
      aria-labelledby="hero-title"
      className="relative flex min-h-[max(860px,100svh)] flex-col overflow-hidden bg-ground max-[720px]:min-h-[max(960px,100svh)]"
    >
      {/* The WebGL tiers draw the cube on one fixed canvas under the type, over the era stage's floor. */}
      <CubeStage />
      <div
        aria-hidden="true"
        className="pk-hero-fade pointer-events-none absolute inset-x-0 bottom-0 h-[300px] bg-linear-to-b from-ground/0 to-ground/86"
      />
      {/* Shown only in the css tier (globals.css); the WebGL tiers draw the cube instead. */}
      <div aria-hidden="true" className="css-hero hidden">
        <div className="css-hero__stage absolute left-[72%] top-[45%] -translate-1/2 max-wide:left-1/2 max-wide:top-[calc(96px+var(--pk-hero-slot)/2)]">
          <div className="css-hero__grid absolute inset-0 motion-safe:transition-[translate] motion-safe:duration-(--pk-dur-3) motion-safe:ease-(--pk-ease-out)">
            <div className="css-hero__glow absolute left-1/2 top-1/2 h-[240%] w-[240%] -translate-1/2 bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--pk-accent)_17%,transparent),color-mix(in_srgb,var(--pk-accent)_5%,transparent)_55%,transparent)]" />
            <div className="css-hero__floor absolute left-1/2 top-[94%] -translate-1/2" />
            <div className="css-hero__pool absolute left-1/2 top-[94%] h-[34%] w-[150%] -translate-1/2 bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--pk-accent)_30%,transparent),color-mix(in_srgb,var(--pk-accent)_8%,transparent)_60%,transparent)]" />
            <div className="css-hero__shadow absolute left-1/2 top-[95%] h-[20%] w-[118%] -translate-1/2 bg-[radial-gradient(closest-side,rgb(0_0_0/0.82),rgb(0_0_0/0.4)_60%,transparent)]" />
          </div>
          <div className="css-hero__front absolute inset-0 motion-safe:transition-[translate] motion-safe:duration-(--pk-dur-3) motion-safe:ease-(--pk-ease-out)">
            <div className="css-hero__plan hidden absolute left-1/2 top-1/2 -translate-1/2 grid-cols-[repeat(3,1fr)] opacity-0 transition-[opacity] duration-(--pk-dur-4) ease-(--pk-ease-out)">
              {PLAN_SQUARES.map(({ column, style }) => (
                <span key={column} data-plan-square style={style} />
              ))}
            </div>
            <ScoreCube variant="index" className="css-hero__cube absolute inset-0 block h-full w-full overflow-visible" />
          </div>
        </div>
      </div>
      <div className="shell relative z-[2] flex flex-1 flex-col justify-end pt-[168px] pb-[104px]">
        {/* Below 900 px the cube stands here, above the type, and scrolls away with the hero (CubeStage, eras/fold). The scene
            clips to this box, so it is 0.2 slot-widths taller than the cube's square, below it: the reflection fades out inside
            the box instead of being cut by its edge. The scene anchors the cube at 0.7 of the box's height, so the margins
            pull the box up by 0.14 and give back 0.06 below; the type's place is the square's, as before. */}
        <div className="pk-slot hidden max-wide:grid max-wide:place-items-center max-wide:pointer-events-none max-wide:w-(--pk-hero-slot) max-wide:aspect-[1/1.2] max-wide:mx-auto max-wide:-mt-[calc(var(--pk-hero-slot)*0.14)] max-wide:mb-[calc(28px-var(--pk-hero-slot)*0.06)]" data-slot="hero" aria-hidden="true" />
        <p data-hero-safe className="fade-in label-mono mb-[22px] w-fit text-muted animate-[pk-fade_var(--pk-dur-5)_var(--pk-ease-out)_calc(var(--pk-stagger-line)*5)_both]">{hero.eyebrow}</p>
        <h1
          id="hero-title"
          data-hero-safe
          className="w-fit max-w-full font-display text-hero font-[780] [font-stretch:118%]"
        >
          {hero.titleLines.map((line) => (
            <span key={line} className="line-mask mb-[-0.1em] block overflow-hidden pb-[0.1em]">
              <span className="pk-hero-line">{line}</span>
            </span>
          ))}
        </h1>

        <div className="mt-9 flex flex-wrap items-start justify-between gap-x-14 gap-y-9">
          <div data-hero-safe className="fade-in max-w-[580px] flex-[1_1_420px] animate-[pk-fade_var(--pk-dur-5)_var(--pk-ease-out)_calc(var(--pk-stagger-line)*5)_both]">
            <p className="text-[clamp(17px,1.35vw,19px)] leading-[1.55] text-pretty text-ink-quiet">{hero.lead}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <a
                href={hero.primary.href}
                data-event={hero.primary.event}
                className="pk-btn pk-btn--primary relative isolate overflow-hidden transition-[color] duration-(--pk-dur-3) ease-(--pk-ease-out) focus-visible:text-on-accent data-hover:text-on-accent motion-safe:active:scale-[0.98] inline-flex min-h-[52px] items-center gap-3.5 rounded-[2px] bg-accent px-[22px] text-base font-[650] text-on-accent"
              >
                {hero.primary.label}
                <ArrowRight className="pk-arrow block motion-safe:transition-[translate] motion-safe:duration-(--pk-dur-3) motion-safe:ease-(--pk-ease-snap) size-[18px]" />
              </a>
              <a
                href={hero.secondary.href}
                data-event={hero.secondary.event}
                className="pk-btn relative isolate overflow-hidden transition-[color] duration-(--pk-dur-3) ease-(--pk-ease-out) focus-visible:text-on-accent data-hover:text-on-accent motion-safe:active:scale-[0.98] border border-[color-mix(in_srgb,var(--pk-line)_30%,transparent)] data-hover:border-accent inline-flex min-h-[52px] items-center rounded-[2px] px-[22px] text-base font-[550] text-ink"
              >
                {hero.secondary.label}
              </a>
            </div>
          </div>

          <PlanView />
        </div>
      </div>
    </section>
  );
}
