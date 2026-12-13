"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Ties the Roles list to its timeline: pointing at or focusing anything marked `data-role="<id>"` marks every element
 * with that role `data-lit`, so a row lights its bar and a bar its row. CSS draws the lit state (no animation under
 * reduced motion). Without JavaScript nothing is lit and both still work as links.
 */
export function RolesSync({ className, children }: { className?: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let lit: string | null = null;
    const light = (id: string | null) => {
      if (id === lit) return;
      lit = id;
      for (const on of el.querySelectorAll("[data-lit]")) on.removeAttribute("data-lit");
      if (id) for (const on of el.querySelectorAll(`[data-role="${CSS.escape(id)}"]`)) on.setAttribute("data-lit", "");
      if (id) el.dataset.lit = "";
      else delete el.dataset.lit;
    };
    const roleOf = (target: EventTarget | null) =>
      target instanceof Element ? (target.closest<HTMLElement>("[data-role]")?.dataset.role ?? null) : null;
    /** Back to whatever holds focus inside, or nothing. */
    const rest = () => light(el.contains(document.activeElement) ? roleOf(document.activeElement) : null);

    const onOver = (event: PointerEvent) => light(roleOf(event.target) ?? (el.contains(document.activeElement) ? roleOf(document.activeElement) : null));
    const onFocusIn = (event: FocusEvent) => light(roleOf(event.target));
    const onFocusOut = (event: FocusEvent) => {
      if (!(event.relatedTarget instanceof Node && el.contains(event.relatedTarget))) light(null);
    };
    el.addEventListener("pointerover", onOver);
    el.addEventListener("pointerleave", rest);
    el.addEventListener("focusin", onFocusIn);
    el.addEventListener("focusout", onFocusOut);
    return () => {
      el.removeEventListener("pointerover", onOver);
      el.removeEventListener("pointerleave", rest);
      el.removeEventListener("focusin", onFocusIn);
      el.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  return (
    <div ref={root} className={className}>
      {children}
    </div>
  );
}
