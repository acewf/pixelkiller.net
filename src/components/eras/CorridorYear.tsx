"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { rollDigits } from "./odometer";

/**
 * The year odometer: the years of the two eras the corridor joins, rolled like a mechanical counter as the
 * corridor scrolls past, with one mono line under it. Where scroll-driven animation exists the css scrubs
 * it (globals.css `.pk-odo`); elsewhere this writes the progress as `--p`. Reduced motion and the css tier
 * keep the destination year, static. Decorative: the era header says the same.
 */
export function CorridorYear({ from, to, line, color, spot }: { from: number; to: number; line: string; color: string; spot: string }) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    const corridor = el?.parentElement;
    if (!el || !corridor) return;
    if (CSS.supports("animation-timeline: view()")) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.tier === "css") return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const r = corridor.getBoundingClientRect();
      const h = window.innerHeight;
      // The css range: the corridor's cover timeline, rolling between 20% and 75% of it.
      const cover = (h - r.top) / (h + r.height);
      el.style.setProperty("--p", String(Math.min(1, Math.max(0, (cover - 0.2) / 0.55))));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  return (
    <div ref={root} className="pk-odo" data-spot={spot} aria-hidden="true" style={{ "--odo": color } as CSSProperties}>
      <div className="shell">
        <p className="pk-odo__year flex font-display text-[min(26vw,52svh)] leading-none font-extrabold font-stretch-62% tracking-[-0.02em] tabular-nums max-tab:text-[min(22vw,20svh)]">
          {rollDigits(from, to).map((strip, i) => (
            <span key={i} className="pk-odo__d block h-[1em] overflow-hidden">
              <span className="pk-odo__strip block" style={{ "--steps": strip.length - 1 } as CSSProperties}>
                {strip.map((n, k) => (
                  <i key={k}>{n}</i>
                ))}
              </span>
            </span>
          ))}
        </p>
        <p className="pk-odo__line label-mono mt-3.5 text-(--odo)">{line}</p>
      </div>
    </div>
  );
}
