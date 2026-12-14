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

/** The fill is at rest when the button is not hovered and nothing on it (the fill's clip-path, the colour) is mid-transition. */
function atRest(button: HTMLElement): boolean {
  return !("hover" in button.dataset) && button.getAnimations({ subtree: true }).length === 0;
}

/**
 * Tells every `.pk-btn` which edge the pointer came in through (`data-from`),
 * and drives `data-hover`, so the wipe starts from that edge (CSS :hover would
 * apply before this handler runs and wipe from the previous edge). Delegated, no output.
 */
export function PointerEdge() {
  useEffect(() => {
    const onOver = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const button = (event.target as Element | null)?.closest<HTMLElement>(".pk-btn");
      if (!button || (event.relatedTarget instanceof Node && button.contains(event.relatedTarget))) return;
      // Re-entering while the fill is still travelling (the leave wipe has not finished): keep the
      // edge it is on and let it reverse from where it is. Resetting now would snap it to rest.
      if (!atRest(button)) {
        button.dataset.hover = "";
        return;
      }
      // Set the edge while the fill is still at rest, flush it, then start the wipe.
      // Changing the edge must not itself animate the resting clip, so it is committed with transitions off.
      button.dataset.reset = "";
      delete button.dataset.hover;
      button.dataset.from = nearestEdge(button.getBoundingClientRect(), event.clientX, event.clientY);
      void button.offsetWidth;
      delete button.dataset.reset;
      void button.offsetWidth;
      button.dataset.hover = "";
    };
    const onOut = (event: PointerEvent) => {
      const button = (event.target as Element | null)?.closest<HTMLElement>(".pk-btn");
      if (!button || (event.relatedTarget instanceof Node && button.contains(event.relatedTarget))) return;
      delete button.dataset.hover;
    };
    document.addEventListener("pointerover", onOver, { passive: true });
    document.addEventListener("pointerout", onOut, { passive: true });
    return () => {
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("pointerout", onOut);
    };
  }, []);
  return null;
}
