import type { CSSProperties } from "react";
import type { Chapter } from "@/content/career";
import { formatRange } from "@/content/format";
import { site } from "@/content/site";
import { fill, group, LEDGER_BLOCK } from "./toys/logic";
import { pad } from "../SectionLabel";
import { alsoRoles, chapterYears, mainRole } from "./chapters";
import { EraToy } from "./EraToy";

/** Eras whose title is set letter by letter (each letter wobbles). */
const LETTERED = new Set<Chapter["id"]>(["nutri-ventures"]);

/**
 * A title in its era's type: `accent` (a part of `text`, or all of it) takes the era's accent treatment, and in a
 * lettered era each of its letters is set apart (the wobble). The era's section (`.pk-era[data-era]`) styles it: an era's
 * own header, and a project's panel.
 */
export function EraTitle({
  era,
  text,
  accent,
  id,
  as: Tag = "h3",
  className = "",
  panel,
}: {
  era: Chapter["id"];
  text: string;
  accent: string;
  id: string;
  as?: "h1" | "h3";
  className?: string;
  /** The project panel's heading (`data-panel-heading`). */
  panel?: boolean;
}) {
  const at = Math.max(0, text.indexOf(accent));
  const before = text.slice(0, at);
  const after = text.slice(at + accent.length);
  const lettered = LETTERED.has(era);
  // Lettered: each word (split after a hyphen too) holds its letters together, so a line breaks only between words.
  let i = 0;
  const letters = accent.split(/(?<=[-\s])/).map((word) => (
    <span key={i} className="inline-block whitespace-nowrap">
      {[...word].map((c) => (
        <i key={i} className="pk-l inline-block not-italic" style={{ "--i": i++ } as CSSProperties}>
          {c === " " ? "\u00a0" : c}
        </i>
      ))}
    </span>
  ));
  return (
    <Tag id={id} className={`pk-era__title mt-4.5 mb-2.5 font-display text-[clamp(44px,6.2vw,96px)] leading-[0.92] font-extrabold font-stretch-118% tracking-[-0.03em] text-balance ${className}`.trim()} aria-label={lettered ? text : undefined} data-panel-heading={panel ? "" : undefined}>
      <span className="pk-era__t block">
        {before}
        <span className="a">{lettered ? letters : accent}</span>
        {after}
      </span>
    </Tag>
  );
}

/**
 * An era's first screen: the meta line opened by the orange square, the title with its accent word,
 * the role and its remit, the short roles folded into the era, and the toy, where the era has one.
 */
export function EraHeader({ ch }: { ch: Chapter }) {
  const { work, months, roles } = site;
  const role = mainRole(ch);
  const decor = work.eras.decor;
  return (
    // At least a screen tall, its content centred; below 900px the era's object stands in its slot above the header,
    // and the header follows it in the flow.
    <div className="pk-era__head flex min-h-svh flex-col justify-center pt-30 pb-14 max-wide:min-h-0 max-wide:justify-start max-wide:pt-5 max-wide:pb-12">
      <p className="pk-era__meta label-mono flex flex-wrap items-center gap-x-[0.9em] gap-y-0 text-muted">
        <span>
          {work.eras.meta} <b>{pad(ch.n)}</b> / {pad(site.career.chapters.length)}
        </span>
        <span>{chapterYears(ch)}</span>
        {role.place && <span>{role.place}</span>}
      </p>
      <EraTitle era={ch.id} text={ch.title} accent={ch.accent} id={`era-${ch.id}-title`} className="reveal" />
      {ch.id === "ledger" && (
        <p className="pk-era__chip label-mono mt-1 inline-flex items-center gap-2.5 self-start px-2.5 py-[7px]" aria-hidden="true">
          {fill(work.eras.toys.ledger.chip, { block: group(LEDGER_BLOCK) })}
        </p>
      )}
      {ch.id === "leo-burnett" && (
        // The text is a CSS `content` (not a node): the run is wider than the strip, and axe measures contrast at the
        // centre of a text node's box, which lies in the clipped part, over whatever the era has behind it.
        <p
          className="pk-adstrip label-mono mt-1.5 mb-1 overflow-hidden bg-ink py-1.5 font-bold whitespace-nowrap text-ground"
          aria-hidden="true"
          data-speak={Array.from({ length: 4 }, () => decor.adSpeak).join(" ")}
        />
      )}
      <p className="pk-era__role mt-3 mb-1.5 text-[clamp(18px,1.6vw,22px)] leading-[1.15] font-bold font-stretch-110%">
        {role.org !== ch.title && <>{role.org} </>}
        <span>{role.title}</span>
      </p>
      <p className="reveal mt-3 max-w-[34em] text-[19px] leading-[1.5] text-pretty text-ink-soft">{role.remit}</p>
      {alsoRoles(ch).map((r) => (
        <p key={r.id} className="pk-era__also mt-3.5 max-w-[60ch] text-[14px] leading-[1.55] text-pretty text-muted">
          <span className="pk-era__also-label label-mono">{work.eras.also} ·</span>{" "}
          <b>{r.org}</b>, {r.title}, {formatRange(r.start, r.end, months, roles.present)}. {r.remit}
        </p>
      ))}
      {ch.id in work.eras.toys && (
        // Below 900px the toy leads the column, right under the era's slot, so what it does on the stage is on screen
        // when a thumb presses it (after the text it sat a screen below the scene). The DOM order, and so the reading
        // and Tab order, still puts it after the text.
        <div className="pk-era__toy reveal max-wide:order-first max-wide:mb-6">
          <EraToy era={ch.id} />
        </div>
      )}
    </div>
  );
}
