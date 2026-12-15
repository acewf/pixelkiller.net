"use client";

import { useEffect, useRef } from "react";
import { frameScrollY } from "@/motion/frame";

const SCROLLED_AFTER = 40;

/**
 * The header's two scroll behaviours, as one scroll handler that reads no layout: `data-scrolled`
 * on the header once the page is 40 px down (the hairline and veil), and a 6 px
 * accent square that slides under the link of the section being read. It sits
 * inside the desktop <nav>, which must be `position: relative`.
 */
export function NavEffects() {
  const marker = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = marker.current;
    const nav = el?.parentElement;
    const header = el?.closest("header");
    if (!el || !nav || !header) return;

    const links = Array.from(nav.querySelectorAll<HTMLAnchorElement>(":scope > ul a"))
      .map((a) => ({ a, id: a.getAttribute("href")?.split("#")[1] ?? "" }))
      .filter(({ id }) => id);

    // Where each section starts in the document and where each link sits in the nav, measured when layout changes (a
    // ResizeObserver's callback runs after layout, so its reads are free) and never on a scroll frame: there a rect read
    // would force the layout of whatever the stages just wrote (a tag's text, a build) before the frame could paint.
    let tops: number[] = [];
    let xs: (number | null)[] = [];
    // The viewport's height too: `innerHeight` lays the page out as a rect does.
    let vh = 0;
    const measure = () => {
      const y = window.scrollY;
      vh = window.innerHeight;
      const left = nav.getBoundingClientRect().left;
      tops = links.map(({ id }) => {
        const section = document.getElementById(id);
        return section ? section.getBoundingClientRect().top + y : Infinity;
      });
      xs = links.map(({ a }) => {
        const box = a.getBoundingClientRect();
        return box.width > 0 ? box.left - left : null;
      });
    };

    let frame = 0;
    const update = () => {
      frame = 0;
      // Read once a frame for every reader (motion/frame): read here, after the era stage had written, it restyled the
      // page again before the frame's own pass.
      const y = frameScrollY();
      header.toggleAttribute("data-scrolled", y > SCROLLED_AFTER);

      // The last section whose top has passed 40% of the viewport is the one being read.
      const line = y + vh * 0.4;
      let active = -1;
      tops.forEach((top, i) => {
        if (top <= line) active = i;
      });
      const x = active >= 0 ? xs[active] : null;
      if (x !== null && x !== undefined) {
        el.style.setProperty("--x", `${x}px`);
        el.toggleAttribute("data-on", true);
        // Place it with no slide the first time, then let moves travel.
        requestAnimationFrame(() => el.toggleAttribute("data-ready", true));
      } else {
        el.toggleAttribute("data-on", false);
        el.toggleAttribute("data-ready", false);
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const remeasure = () => {
      measure();
      schedule();
    };

    // Anything above a section that changes height moves it, and changes the body's height too; the nav's own box moves
    // its links. Each observation starts with one callback, which takes the first measure.
    const sizes = new ResizeObserver(remeasure);
    sizes.observe(document.body);
    sizes.observe(nav);
    measure();
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", remeasure);
    document.fonts?.ready.then(remeasure);
    return () => {
      sizes.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", remeasure);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <span
      ref={marker}
      aria-hidden="true"
      className="pk-nav-marker pointer-events-none absolute bottom-[3px] left-0 size-[6px] bg-accent opacity-0 data-on:opacity-100 max-tab:hidden motion-safe:transition-[opacity] motion-safe:duration-(--pk-dur-3) motion-safe:ease-(--pk-ease-out)"
    />
  );
}
