"use client";

import { useEffect } from "react";

/**
 * Loads the Craft figures' script once the section is within a screen of the viewport, and runs it.
 * Until then the figures show their stills and the buttons stay disabled.
 */
export function CraftEnhancer({ id }: { id: string }) {
  useEffect(() => {
    const section = document.getElementById(id);
    if (!section) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    const near = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        near.disconnect();
        import("./demos")
          .then((m) => {
            if (!cancelled) stop = m.mountCraft(section);
          })
          .catch(() => {
            /* a failed chunk: the stills stand on their own */
          });
      },
      { rootMargin: "100% 0px" },
    );
    near.observe(section);
    return () => {
      cancelled = true;
      near.disconnect();
      stop?.();
    };
  }, [id]);
  return null;
}
