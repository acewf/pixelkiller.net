"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Wrapper that plays a draw-in once when it scrolls into view. Server markup is
 * the settled state. A wrapper that starts below the fold is armed
 * (`data-draw="armed"`) and flipped to "in" on entry; one already on screen, or
 * under reduced motion, is left alone. The CSS that reads the attribute lives
 * in globals.css (`.pk-sep`).
 */
export function DrawIn({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver !== "function") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight * 0.9) return;

    el.dataset.draw = "armed";
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        el.dataset.draw = "in";
        observer.disconnect();
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
