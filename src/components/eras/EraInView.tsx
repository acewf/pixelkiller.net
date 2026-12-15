"use client";

import { useEffect, useRef } from "react";

/**
 * Marks its era section `data-inview="1"` while it is within a viewport of the screen and `"0"` beyond, so the era's
 * looping accents (bulbs, wobble, beat) can rest offscreen (era-accents.css). Before this runs, or without JavaScript,
 * the attribute is absent and the accents run as they always did. Renders nothing.
 */
export function EraInView() {
  const mark = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const section = mark.current?.closest("section");
    if (!section) return;
    const io = new IntersectionObserver(
      (entries) => {
        const last = entries[entries.length - 1];
        section.dataset.inview = last.isIntersecting ? "1" : "0";
      },
      { rootMargin: "100% 0px" },
    );
    io.observe(section);
    return () => {
      io.disconnect();
      delete section.dataset.inview;
    };
  }, []);

  return <span ref={mark} hidden />;
}
