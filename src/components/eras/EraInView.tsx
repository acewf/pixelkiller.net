"use client";

import { useEffect, useRef } from "react";
import { dur } from "@/motion/tokens";

/** The share of an era's slot that must be on screen, under the header, for its toy to show (below 900 px). */
export const SCENE_SHOWN = 0.9;

/**
 * Marks its era section `data-inview="1"` while it is within a viewport of the screen and `"0"` beyond, so the era's
 * looping accents (bulbs, wobble, beat) can rest offscreen (era-accents.css), and `data-scrolling` while the page scrolls
 * with it in view, until it has been still for a moment: below 900px the beat, which re-sets its title's type on every
 * step, rests while the page moves. Before this runs, or without JavaScript, the attributes are absent and the accents
 * run as they always did.
 *
 * It also marks the toy (`.pk-era__toy`) `data-scene="in"` while the era's slot, where its scene stands below 900 px, is
 * at least `SCENE_SHOWN` on screen under the header, and `"out"` once it starts to leave: a button that acts on the scene
 * is never pressable while what it acts on is off screen (eras.css fades it and lets taps through below 900 px; from
 * 900 px up the scene is a backdrop that is always on screen, the slot has no box and the mark is ignored). Renders
 * nothing.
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
    // The slot's share on screen below the header: the fixed header's height off the top, none where the header scrolls
    // away with the page (a short landscape phone, chrome.css). Measured again only as the window is resized.
    const slot = section.querySelector<HTMLElement>(":scope > [data-slot]");
    const toy = section.querySelector<HTMLElement>(".pk-era__toy");
    const head = document.querySelector<HTMLElement>(".pk-header");
    let seen: IntersectionObserver | null = null;
    let margin = -1;
    const watch = () => {
      if (!slot || !toy) return;
      const m = head && getComputedStyle(head).position === "fixed" ? head.offsetHeight : 0;
      if (m === margin) return;
      margin = m;
      seen?.disconnect();
      seen = new IntersectionObserver(
        (entries) => {
          const e = entries[entries.length - 1];
          toy.dataset.scene = e.isIntersecting && e.intersectionRatio >= SCENE_SHOWN - 0.001 ? "in" : "out";
        },
        { rootMargin: `-${m}px 0px 0px 0px`, threshold: [0, SCENE_SHOWN, 1] },
      );
      seen.observe(slot);
    };
    watch();
    window.addEventListener("resize", watch);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      io.disconnect();
      seen?.disconnect();
      window.removeEventListener("resize", watch);
      if (toy) delete toy.dataset.scene;
      window.removeEventListener("scroll", onScroll);
      window.clearTimeout(timer);
      delete section.dataset.inview;
      delete section.dataset.scrolling;
    };
  }, []);

  return <span ref={mark} hidden />;
}
