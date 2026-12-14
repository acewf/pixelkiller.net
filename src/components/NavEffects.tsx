"use client";

import { useEffect, useRef } from "react";

const SCROLLED_AFTER = 40;

/**
 * The header's two scroll behaviours, as one scroll handler: `data-scrolled`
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

    let frame = 0;
    const update = () => {
      frame = 0;
      header.toggleAttribute("data-scrolled", window.scrollY > SCROLLED_AFTER);

      // The last section whose top has passed 40% of the viewport is the one being read.
      let active: (typeof links)[number] | null = null;
      for (const link of links) {
        const section = document.getElementById(link.id);
        if (section && section.getBoundingClientRect().top <= window.innerHeight * 0.4) active = link;
      }
      const box = active?.a.getBoundingClientRect();
      const navBox = nav.getBoundingClientRect();
      if (active && box && box.width > 0) {
        el.style.setProperty("--x", `${box.left - navBox.left}px`);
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

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    document.fonts?.ready.then(schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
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
