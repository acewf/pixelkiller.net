"use client";

import { useEffect, useRef } from "react";
import { chromeState } from "@/components/chrome/chromeState";
import { site } from "@/content/site";
import { frameScrollY } from "@/motion/frame";
import { pad } from "../SectionLabel";
import { watchGround } from "./ground";

const { career, work, chrome } = site;

/**
 * The nine eras as a 3×3 rail fixed at the right edge (900 px and up), shown only while Work is under the
 * viewport's centre. The era under the centre is marked `aria-current`. It also tells the chrome which era
 * that is (the readout's `ERA 04 / 09 · GAMESYS`) and starts the ground watch (ground.ts) that flips the
 * chrome's ink over the light eras. An IntersectionObserver on a line through the viewport's centre says
 * when anything changes (and the scroll, for jumps between corridors); the era is then read from the sections'
 * positions, so it is the same whichever way the page got there (a scroll, a hash load, Back).
 */
export function EraRail() {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const nav = ref.current;
    const workEl = document.getElementById(work.id);
    const sections = career.chapters.map((ch) => document.getElementById(`era-${ch.id}`));
    if (!nav || !workEl || sections.some((s) => !s)) return;
    const links = Array.from(nav.querySelectorAll<HTMLAnchorElement>("a[data-rail]"));

    // Where Work and each era start in the document, measured as the page's layout changes (a ResizeObserver's callback
    // comes after layout, where a read is free), and the scroll read once a frame (motion/frame): read on a scroll frame,
    // after the era stage had written, the rects restyled and laid the page out again before the frame's own pass.
    let vh = 0;
    let span = { top: 0, bottom: 0 };
    let tops: number[] = [];
    const measure = () => {
      const y = window.scrollY;
      vh = window.innerHeight;
      const box = workEl.getBoundingClientRect();
      span = { top: box.top + y, bottom: box.bottom + y };
      tops = sections.map((s) => s!.getBoundingClientRect().top + y);
    };
    let shown = -2;
    const resolve = () => {
      const centre = frameScrollY() + vh / 2;
      const inWork = span.top <= centre && span.bottom > centre;
      let n = 0;
      tops.forEach((top, i) => {
        if (top <= centre) n = i + 1;
      });
      const at = inWork ? n : -1;
      if (at === shown) return;
      shown = at;
      nav.toggleAttribute("data-on", inWork);
      links.forEach((a, i) => {
        if (i + 1 === at) a.setAttribute("aria-current", "true");
        else a.removeAttribute("aria-current");
      });
      const ch = career.chapters[n - 1];
      chromeState.setEra(inWork ? { n, name: ch ? ch.name : chrome.readout.datum, build: ch ? 1 : 0 } : null);
    };

    const observer = new IntersectionObserver(resolve, { rootMargin: "-50% 0px -50% 0px" });
    observer.observe(workEl);
    for (const s of sections) observer.observe(s!);
    // A jump from one corridor to another crosses no observed edge at the centre: read the scroll too, once a frame.
    let frame = 0;
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(() => ((frame = 0), resolve()));
    };
    const remeasure = () => {
      measure();
      resolve();
    };
    const sizes = new ResizeObserver(remeasure);
    sizes.observe(document.body);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", remeasure);
    measure();
    resolve();
    const stopGround = watchGround();
    return () => {
      observer.disconnect();
      sizes.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", remeasure);
      stopGround();
      chromeState.setEra(null);
    };
  }, []);

  return (
    <nav ref={ref} data-chrome-ink aria-hidden="true" aria-label={work.eras.railLabel} className="pk-rail invisible fixed top-1/2 right-[18px] z-8 grid translate-y-[-50%] grid-cols-[repeat(3,10px)] gap-2 opacity-0 data-on:visible data-on:opacity-100 max-wide:hidden">
      {career.chapters.map((ch) => (
        <a key={ch.id} href={`#era-${ch.id}`} tabIndex={-1} data-rail={ch.id} data-swatch={ch.id}>
          <span className="sr-only">
            {work.eras.meta} {pad(ch.n)}, {ch.name}
          </span>
        </a>
      ))}
    </nav>
  );
}
