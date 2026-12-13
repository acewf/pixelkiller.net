import type { CSSProperties } from "react";
import { site } from "@/content/site";
import { ERAS } from "@/theme/eras";
import { pad } from "../SectionLabel";
import { chapterYears } from "./chapters";

/** The nine eras as the plan again: a 3×3 grid of links under the Work heading, newest first. */
export function EraList() {
  const { career, work } = site;
  return (
    <nav aria-label={work.eras.listLabel} className="pk-era-list-nav">
      <ol className="pk-era-list label-mono">
        {career.chapters.map((ch) => (
          <li key={ch.id}>
            <a href={`#era-${ch.id}`} style={{ "--dot": ERAS[ch.id].dot } as CSSProperties}>
              <span>
                <b>{pad(ch.n)}</b>
                <span className="pk-era-list__sep"> · </span>
                <span className="pk-era-list__years">{chapterYears(ch)}</span>
              </span>
              <span className="sr-only">, </span>
              <strong>{ch.name}</strong>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
