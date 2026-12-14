import { site } from "@/content/site";
import { pad } from "../SectionLabel";
import { chapterYears } from "./chapters";

/** The nine eras as the plan again: a 3×3 grid of links under the Work heading, newest first. */
export function EraList() {
  const { career, work } = site;
  return (
    <nav aria-label={work.eras.listLabel} className="pk-era-list-nav">
      <ol className="pk-era-list label-mono mt-[clamp(40px,5vw,64px)] grid max-w-[640px] grid-cols-3 border-t border-l border-t-[color-mix(in_srgb,var(--pk-line)_16%,transparent)] border-l-[color-mix(in_srgb,var(--pk-line)_16%,transparent)]">
        {career.chapters.map((ch) => (
          <li key={ch.id}>
            <a href={`#era-${ch.id}`} data-swatch={ch.id}>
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
