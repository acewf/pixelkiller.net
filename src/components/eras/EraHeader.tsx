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

function Title({ ch }: { ch: Chapter }) {
  const at = ch.title.indexOf(ch.accent);
  const before = ch.title.slice(0, at);
  const after = ch.title.slice(at + ch.accent.length);
  const lettered = LETTERED.has(ch.id);
  // Lettered: each word (split after a hyphen too) holds its letters together, so a line breaks only between words.
  let i = 0;
  const letters = ch.accent.split(/(?<=[-\s])/).map((word) => (
    <span key={i} className="pk-word">
      {[...word].map((c) => (
        <i key={i} className="pk-l" style={{ "--i": i++ } as CSSProperties}>
          {c === " " ? "\u00a0" : c}
        </i>
      ))}
    </span>
  ));
  return (
    <h3 id={`era-${ch.id}-title`} className="pk-era__title reveal" aria-label={lettered ? ch.title : undefined}>
      <span className="pk-era__t">
        {before}
        <span className="a">{lettered ? letters : ch.accent}</span>
        {after}
      </span>
    </h3>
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
        <span>· {chapterYears(ch)}</span>
        {role.place && <span>· {role.place}</span>}
      </p>
      <Title ch={ch} />
      {ch.id === "ledger" && (
        <p className="pk-era__chip label-mono" aria-hidden="true">
          {fill(work.eras.toys.ledger.chip, { block: group(LEDGER_BLOCK) })}
        </p>
      )}
      {ch.id === "leo-burnett" && (
        <p className="pk-adstrip label-mono" aria-hidden="true">
          <span>{Array.from({ length: 4 }, () => decor.adSpeak).join(" ")}</span>
        </p>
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
