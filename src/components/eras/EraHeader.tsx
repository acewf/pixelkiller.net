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
    <span key={i} className="pk-word">
      {[...word].map((c) => (
        <i key={i} className="pk-l" style={{ "--i": i++ } as CSSProperties}>
          {c === " " ? "\u00a0" : c}
        </i>
      ))}
    </span>
  ));
  return (
    <Tag id={id} className={`pk-era__title ${className}`.trim()} aria-label={lettered ? text : undefined} data-panel-heading={panel ? "" : undefined}>
      <span className="pk-era__t">
        {before}
        <span className="a">{lettered ? letters : accent}</span>
        {after}
      </span>
    </Tag>
  );
}

/**
 * An era's first screen: the meta line opened by the orange square, the title with its accent word,
 * the role and its remit, the short roles folded into the era, and the toy.
 */
export function EraHeader({ ch }: { ch: Chapter }) {
  const { work, months, roles } = site;
  const role = mainRole(ch);
  const decor = work.eras.decor;
  return (
    <div className="pk-era__head">
      <p className="pk-era__meta label-mono">
        <span>
          {work.eras.meta} <b>{pad(ch.n)}</b> / {pad(site.career.chapters.length)}
        </span>
        <span>{chapterYears(ch)}</span>
        {role.place && <span>{role.place}</span>}
      </p>
      <EraTitle era={ch.id} text={ch.title} accent={ch.accent} id={`era-${ch.id}-title`} className="reveal" />
      {ch.id === "ledger" && (
        <p className="pk-era__chip label-mono" aria-hidden="true">
          {fill(work.eras.toys.ledger.chip, { block: group(LEDGER_BLOCK) })}
        </p>
      )}
      {ch.id === "leo-burnett" && (
        // The text is a CSS `content` (not a node): the run is wider than the strip, and axe measures contrast at the
        // centre of a text node's box, which lies in the clipped part, over whatever the era has behind it.
        <p
          className="pk-adstrip label-mono"
          aria-hidden="true"
          data-speak={Array.from({ length: 4 }, () => decor.adSpeak).join(" ")}
        />
      )}
      <p className="pk-era__role">
        {role.org !== ch.title && <>{role.org} </>}
        <span>{role.title}</span>
      </p>
      <p className="pk-era__remit reveal">{role.remit}</p>
      {alsoRoles(ch).map((r) => (
        <p key={r.id} className="pk-era__also">
          <span className="pk-era__also-label label-mono">{work.eras.also} ·</span>{" "}
          <b>{r.org}</b>, {r.title}, {formatRange(r.start, r.end, months, roles.present)}. {r.remit}
        </p>
      ))}
      <div className="reveal">
        <EraToy era={ch.id} />
      </div>
    </div>
  );
}
