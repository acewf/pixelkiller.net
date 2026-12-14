import type { CSSProperties, ReactNode } from "react";
import { CENTRE, CELL_COUNT } from "@/content/career";
import { CRAFT_FACTS, fillFacts } from "@/content/facts";
import { site, type CraftItem } from "@/content/site";
import { intro } from "@/motion/tokens";
import { BASE, ERAS, type Hex } from "@/theme/eras";
import { EDGE, FACES, cellTransform } from "./cube";

/**
 * The Craft rows' live figures, as server markup. Each renders its still: the end state, which is what
 * reduced motion and a page without the demo script show. `demos.ts` animates the same nodes.
 */

const mark = (item: CraftItem, key: string) => fillFacts(item.demo.marks?.[key] ?? "");
const AXES = [0, 1, 2] as const;

function Cube({ item }: { item: CraftItem }) {
  const { career } = site;
  const filled = new Set(career.projects.map((p) => p.cell.join(",")));
  const accent = career.projects[0]?.cell.join(",");
  const cells = AXES.flatMap((x) => AXES.flatMap((y) => AXES.map((z) => [x, y, z] as const)))
    .filter((c) => c.join(",") !== CENTRE.join(","))
    .sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
  const kind = (key: string) => (key === accent ? "accent" : filled.has(key) ? "solid" : "wire");
  return (
    <>
      <svg viewBox={`-160 ${-100 + EDGE / 2} 320 200`} className="block h-full w-full overflow-visible">
        <defs>
          {(["solid", "accent", "wire"] as const).map((k) => (
            <g key={k} id={`pk-fig-${k}`} className={`pk-fig__cell pk-fig__cell--${k}`}>
              <polygon points={FACES.top} data-face="top" />
              <polygon points={FACES.left} data-face="left" />
              <polygon points={FACES.right} data-face="right" />
            </g>
          ))}
        </defs>
        {cells.map((c) => (
          <use key={c.join(",")} href={`#pk-fig-${kind(c.join(","))}`} data-cell={c.join(",")} transform={cellTransform(c, 1)} />
        ))}
      </svg>
      <span className="pk-fig__tag absolute z-2 whitespace-nowrap bottom-[12px] left-[14px]" aria-hidden="true">
        ← {mark(item, "from")}
      </span>
      <span className="pk-fig__tag absolute z-2 whitespace-nowrap right-[14px] bottom-[12px]" aria-hidden="true">
        {mark(item, "to")} →
      </span>
    </>
  );
}

function Intro({ item }: { item: CraftItem }) {
  // Three floor plans of nine, newest layer on the left as in the hero's plan; cells fill left to right.
  const layers = [0, 1, 2];
  return (
    <div className="absolute inset-0 grid grid-rows-[1fr_auto_auto] items-center gap-[12px] px-[20px] pt-[40px] pb-[16px]" data-loaded="">
      <span className="pk-fig__tag absolute z-2 whitespace-nowrap top-[12px] right-[14px]" data-clock>
        {CELL_COUNT} / {CELL_COUNT}
      </span>
      <div className="flex justify-center gap-[clamp(14px,4cqw,28px)]">
        {layers.map((layer) => (
          <div key={layer} className="pk-fig__layer grid grid-cols-[repeat(3,clamp(17px,5.4cqw,34px))] gap-[clamp(4px,1cqw,7px)]">
            {Array.from({ length: 9 }, (_, i) => (
              <i key={i} data-fill={layer * 9 + i} data-on="" />
            ))}
          </div>
        ))}
      </div>
      <ul className="pk-fig__jobs flex flex-wrap justify-center gap-x-[14px] gap-y-[6px]">
        {(["fonts", "compile", "frame"] as const).map((job) => (
          <li key={job} data-job={job} data-on="">
            {mark(item, job)}
          </li>
        ))}
      </ul>
      <div className="pk-fig__track relative h-[30px] border-t border-t-[color-mix(in_srgb,var(--pk-ink)_40%,transparent)]" style={{ "--min": intro.min / intro.cap, "--t": 1 } as CSSProperties}>
        <i className="pk-fig__fill absolute top-[-2px] left-0 h-[3px] w-full origin-left" />
        <i className="pk-fig__minmark absolute top-[-5px] h-[9px] w-px bg-ink" />
        <span className="pk-fig__mintext absolute top-[10px] translate-x-[-50%]">{mark(item, "min")}</span>
        <span className="pk-fig__captext absolute top-[10px] right-0">{mark(item, "cap")}</span>
      </div>
    </div>
  );
}

function Kill({ item }: { item: CraftItem }) {
  return (
    <div className="absolute inset-0 cursor-pointer" data-stage data-first={CRAFT_FACTS.killFirst} data-later={CRAFT_FACTS.killLater}>
      <span className="pk-fig__tag absolute z-2 whitespace-nowrap top-[12px] left-[14px]">
        {mark(item, "next")} <b data-next>{CRAFT_FACTS.killFirst}</b>
      </span>
      <span className="pk-fig__tag absolute z-2 whitespace-nowrap top-[12px] right-[14px]">
        {mark(item, "kills")} <b data-kills>00</b>
      </span>
      <i className="pk-fig__hollow absolute inset-x-[17%] top-[26%] bottom-[18%] hidden" />
      <div className="pk-fig__tile absolute inset-x-[17%] top-[26%] bottom-[18%] box-border flex flex-col justify-between overflow-hidden px-[clamp(14px,3.4cqw,20px)] py-[clamp(12px,3cqw,18px)]" data-tile>
        <span className="pk-fig__tilecell flex items-center gap-[8px]">
          <i />
          {mark(item, "cell")}
        </span>
        <span className="font-display text-[clamp(20px,5.6cqw,32px)] leading-[1.05] font-bold tracking-[-0.01em] text-ink normal-case">{mark(item, "title")}</span>
        <span className="pk-fig__tilemeta">{mark(item, "meta")}</span>
      </div>
    </div>
  );
}

/** The measurement behind the figure: 400 scroll frames (see the header comment of src/webgl/core/htmlStage.ts). */
const FRAMES = 400;
/** The bars' axis runs from 0 to this many milliseconds. */
const AXIS_MS = 2;

function Bars({ item }: { item: CraftItem }) {
  // The figure reads "<fast> ms vs <slow> ms"; the bars are drawn from the same two numbers.
  const [fast, slow] = (item.figure.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  const rows = [
    { key: "fast", ms: fast, label: mark(item, "fast") },
    { key: "slow", ms: slow, label: mark(item, "slow") },
  ];
  return (
    <div className="absolute inset-0 flex flex-col justify-center gap-[clamp(14px,3.4cqw,22px)] px-[20px] pt-[40px] pb-[10px]" data-frames={FRAMES}>
      <span className="pk-fig__tag absolute z-2 whitespace-nowrap top-[12px] right-[14px]">
        {mark(item, "frame")} <b data-frame>{FRAMES}</b> / {FRAMES}
      </span>
      {rows.map((r) => (
        <div key={r.key} className="grid gap-[6px]">
          <span className="pk-fig__barlabel flex justify-between gap-[8px]">
            {r.label}
            <b>{r.ms} ms</b>
          </span>
          <span className={`pk-fig__bar pk-fig__bar--${r.key} relative block h-[clamp(12px,3.4cqw,20px)] bg-[color-mix(in_srgb,var(--pk-ink)_10%,transparent)]`} data-bar={r.ms / AXIS_MS} style={{ "--v": r.ms / AXIS_MS } as CSSProperties} />
        </div>
      ))}
      <div className="pk-fig__axis relative mt-[-4px] h-[14px] border-t border-t-[color-mix(in_srgb,var(--pk-ink)_40%,transparent)]" aria-hidden="true">
        {[0, 0.5, 1, 1.5, 2].map((t) => (
          <span key={t} style={{ "--at": t / AXIS_MS } as CSSProperties}>
            {t === AXIS_MS ? `${t.toFixed(1)} ms` : t ? t.toFixed(1) : "0"}
          </span>
        ))}
      </div>
    </div>
  );
}

function Gates({ item }: { item: CraftItem }) {
  return (
    <div className="absolute inset-0 grid content-center justify-items-center gap-[clamp(18px,4cqw,28px)] px-[20px] pt-[36px] pb-[16px]">
      <span className="pk-fig__tag absolute z-2 whitespace-nowrap top-[12px] right-[14px] pk-fig__stamp invisible border border-current px-[6px] py-[3px] data-on:visible" data-stamp data-on="">
        {mark(item, "done")}
      </span>
      <ol className="pk-fig__steps flex items-start gap-[clamp(30px,8cqw,52px)]">
        {["spec", "build", "review"].map((step, i) => (
          <li key={step} data-step={i} data-on="">
            <i />
            <span>{mark(item, step)}</span>
          </li>
        ))}
      </ol>
      <ul className="pk-fig__checks flex flex-wrap justify-center gap-x-[14px] gap-y-[6px]">
        {["lint", "types", "unit", "e2e"].map((check, i) => (
          <li key={check} data-check={i} data-on="">
            {mark(item, check)}
          </li>
        ))}
      </ul>
    </div>
  );
}

const FIGURES: Record<CraftItem["id"], (props: { item: CraftItem }) => ReactNode> = {
  cube: Cube,
  intro: Intro,
  kill: Kill,
  "real-pixels": Bars,
  gates: Gates,
};

/**
 * Each figure's own colours (`--fa`, `--fb`): the site orange and an era's accent, read off the dark eras so they hold on
 * the panel. Set in globals.css on `#craft-fig-<id>`, never inline; eras.test.ts fails if the two drift.
 */
export const FIGURE_COLOURS: Record<CraftItem["id"], readonly [Hex, Hex]> = {
  cube: [BASE.accent, ERAS.undrd.acc],
  intro: [BASE.accent, ERAS["square-enix"].acc],
  kill: [ERAS.gamesys.acc, BASE.accent],
  "real-pixels": [BASE.accent, ERAS.gamesys.acc],
  gates: [BASE.accent, ERAS.ledger.acc2],
};

/** The figure's still: the kill's tile starts alive, every other figure in its end state. */
export const stillIsDone = (item: CraftItem) => item.id !== "kill";

/** A row's figure: the drawing (decorative; the status line says what it shows) and its status line. */
export function CraftFigure({ item }: { item: CraftItem }) {
  const Figure = FIGURES[item.id];
  const done = stillIsDone(item);
  return (
    <figure
      className="m-0 w-full max-w-[600px]"
      id={`craft-fig-${item.id}`}
    >
      <div className="pk-fig__frame @container relative aspect-[8/5] touch-pan-y overflow-hidden border border-hairline font-mono text-[clamp(11px,2.4cqw,13px)] leading-[1.2] font-medium tracking-[0.08em] text-ink-quiet uppercase select-none" data-fig={item.id} aria-hidden="true">
        <Figure item={item} />
      </div>
      <figcaption
        className="mt-[12px] min-h-[3em] font-mono text-[12px] leading-[1.5] font-normal text-pretty text-ink-quiet"
        data-status
        data-idle={fillFacts(item.demo.idle)}
        data-done={fillFacts(item.demo.done)}
      >
        {fillFacts(done ? item.demo.done : item.demo.idle)}
      </figcaption>
      {/* The caption is plain text; changes to it are announced politely from this hidden twin (a figcaption takes no live role). */}
      <p role="status" className="sr-only" data-status-live />
    </figure>
  );
}
