"use client";

import { useEffect, useRef } from "react";
import { dur } from "@/motion/tokens";

/**
 * Marks its era section `data-inview="1"` while it is within a viewport of the screen and `"0"` beyond, so the era's
 * looping accents (bulbs, wobble, beat) can rest offscreen (era-accents.css), and `data-scrolling` while the page scrolls
 * with it in view, until it has been still for a moment: below 900px the beat, which re-sets its title's type on every
 * step, rests while the page moves. Before this runs, or without JavaScript, the attributes are absent and the accents
 * run as they always did. Renders nothing.
 */
export function EraInView() {
  const mark = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const section = mark.current?.closest("section");
    if (!section) return;
    let near = false;
    let timer = 0;
    const still = () => {
      timer = 0;
      delete section.dataset.scrolling;
    };
    const onScroll = () => {
      if (!near) return;
      if (timer) window.clearTimeout(timer);
      else section.dataset.scrolling = "";
      timer = window.setTimeout(still, dur[2]);
    };
    const io = new IntersectionObserver(
      (entries) => {
        near = entries[entries.length - 1].isIntersecting;
        section.dataset.inview = near ? "1" : "0";
      },
      { rootMargin: "100% 0px" },
    );
    io.observe(section);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.clearTimeout(timer);
      delete section.dataset.inview;
      delete section.dataset.scrolling;
    };
  }, []);

  return <span ref={mark} hidden />;
}
