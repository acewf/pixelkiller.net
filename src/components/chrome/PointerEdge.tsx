"use client";

import { useEffect } from "react";

type Edge = "left" | "right" | "top" | "bottom";

function nearestEdge(rect: DOMRect, x: number, y: number): Edge {
  const gaps: [Edge, number][] = [
    ["left", Math.abs(x - rect.left)],
    ["right", Math.abs(rect.right - x)],
    ["top", Math.abs(y - rect.top)],
    ["bottom", Math.abs(rect.bottom - y)],
  ];
  return gaps.reduce((a, b) => (b[1] < a[1] ? b : a))[0];
}

/**
 * Tells every `.pk-btn` which edge the pointer came in through (`data-from`),
 * so its fill can wipe in from there. One delegated listener, no render output.
 */
export function PointerEdge() {
  useEffect(() => {
    const onOver = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const button = (event.target as Element | null)?.closest<HTMLElement>(".pk-btn");
      if (!button || (event.relatedTarget instanceof Node && button.contains(event.relatedTarget))) return;
      button.dataset.from = nearestEdge(button.getBoundingClientRect(), event.clientX, event.clientY);
    };
    document.addEventListener("pointerover", onOver, { passive: true });
    return () => document.removeEventListener("pointerover", onOver);
  }, []);
  return null;
}
