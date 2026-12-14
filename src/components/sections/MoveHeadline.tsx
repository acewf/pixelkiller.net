"use client";

import { Fragment, useEffect, useRef } from "react";
import { stepSpring, type SpringOptions, type SpringState } from "@/motion/spring";
import { dur } from "@/motion/tokens";

/** Letters within this distance of the pointer (px) part around it. */
const RADIUS = 120;
/** How far a letter at the pointer itself is pushed (px). */
const PUSH = 26;
/** A spring that settles to within 2% in `dur[3]`: settling time is about 4 / (damping × √stiffness). */
const DAMPING = 0.78;
const PART: SpringOptions = { stiffness: (4 / (DAMPING * (dur[3] / 1000))) ** 2, damping: DAMPING };

/**
 * Contact's closing headline. Its letters part around the pointer and spring back when it leaves. The heading's name
 * is the plain title (sr-only); the letters are decorative copies. Static under reduced motion, on touch, and
 * without JavaScript; the loop runs only while the headline is on screen and something is moving.
 */
export function MoveHeadline({ id, className, title }: { id: string; className?: string; title: string }) {
  const root = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const letters = [...el.querySelectorAll<HTMLElement>("[data-l]")];
    const springs = letters.map(() => ({ x: { value: 0, velocity: 0 } as SpringState, y: { value: 0, velocity: 0 } as SpringState }));
    /** Each letter's centre and half size at rest, relative to the headline's box. */
    let rest: { x: number; y: number; w: number; h: number }[] = [];
    let pointer: { x: number; y: number } | null = null;
    let frame = 0;
    let last = 0;
    let visible = false;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");

    const measure = () => {
      const box = el.getBoundingClientRect();
      rest = letters.map((l, i) => {
        const r = l.getBoundingClientRect();
        // Measure where the letter would sit without its current offset.
        return {
          x: r.left + r.width / 2 - box.left - springs[i].x.value,
          y: r.top + r.height / 2 - box.top - springs[i].y.value,
          w: r.width / 2,
          h: r.height / 2,
        };
      });
    };

    const tick = (now: number) => {
      frame = 0;
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 1 / 60);
      last = now;
      const box = el.getBoundingClientRect();
      let moving = false;
      // Each letter within RADIUS of the pointer (measured to its box) is pushed away from it, harder the closer it is.
      const tx = letters.map(() => 0);
      const ty = letters.map(() => 0);
      if (pointer) {
        rest.forEach((r, i) => {
          const dx = box.left + r.x - pointer!.x;
          const dy = box.top + r.y - pointer!.y;
          const reach = Math.hypot(Math.max(0, Math.abs(dx) - r.w), Math.max(0, Math.abs(dy) - r.h));
          if (reach >= RADIUS) return;
          const k = (1 - reach / RADIUS) ** 2 * PUSH;
          const n = Math.hypot(dx, dy) || 1;
          tx[i] = (dx / n) * k;
          ty[i] = (dy / n) * k * 0.5;
        });
        // The letters are set tight, so a pushed letter would run into a neighbour at rest: a push carries on along
        // the line, away from the pointer, less half of whatever space lies between (a word space keeps half its width).
        const gap = (a: number, b: number) =>
          Math.abs(rest[a].y - rest[b].y) < rest[a].h ? Math.max(0, rest[b].x - rest[b].w - (rest[a].x + rest[a].w)) / 2 : Infinity;
        for (let i = 1; i < rest.length; i++) if (tx[i - 1] > 0) tx[i] = Math.max(tx[i], tx[i - 1] - gap(i - 1, i));
        for (let i = rest.length - 2; i >= 0; i--) if (tx[i + 1] < 0) tx[i] = Math.min(tx[i], tx[i + 1] + gap(i, i + 1));
      }
      letters.forEach((letter, i) => {
        const s = springs[i];
        const mx = stepSpring(s.x, tx[i], dt, PART);
        const my = stepSpring(s.y, ty[i], dt, PART);
        if (mx || my) moving = true;
        letter.style.translate = s.x.value || s.y.value ? `${s.x.value.toFixed(2)}px ${s.y.value.toFixed(2)}px` : "";
      });
      if (moving && visible) frame = requestAnimationFrame(tick);
      else last = 0;
    };
    const wake = () => {
      if (!frame && visible && !reduced.matches) frame = requestAnimationFrame(tick);
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      pointer = { x: event.clientX, y: event.clientY };
      wake();
    };
    const onLeave = () => {
      pointer = null;
      wake();
    };
    const settle = () => {
      // Reduced motion switched on mid-way: put every letter back at once.
      if (!reduced.matches) return;
      cancelAnimationFrame(frame);
      frame = 0;
      for (const [i, letter] of letters.entries()) {
        springs[i].x = { value: 0, velocity: 0 };
        springs[i].y = { value: 0, velocity: 0 };
        letter.style.translate = "";
      }
    };

    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) {
        measure();
        wake();
      }
    });
    seen.observe(el);
    const resized = new ResizeObserver(() => measure());
    resized.observe(el);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("scroll", wake, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    reduced.addEventListener("change", settle);
    return () => {
      cancelAnimationFrame(frame);
      seen.disconnect();
      resized.disconnect();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", wake);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      reduced.removeEventListener("change", settle);
    };
  }, []);

  const words = title.split(" ");
  return (
    <h2 id={id} className={className}>
      <span className="sr-only">{title}</span>
      <span ref={root} aria-hidden="true" className="pk-move">
        {words.map((word, w) => (
          <Fragment key={w}>
            {w > 0 && " "}
            <span className="inline-block whitespace-nowrap">
              {[...word].map((ch, i) => (
                <span key={i} data-l="" className="inline-block will-change-[translate] motion-reduce:translate-none! motion-reduce:will-change-auto">
                  {ch}
                </span>
              ))}
            </span>
          </Fragment>
        ))}
      </span>
    </h2>
  );
}
