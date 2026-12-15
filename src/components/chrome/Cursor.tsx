"use client";

import { useEffect, useRef } from "react";
import { site } from "@/content/site";
import { SNAPPY, stepSpring, type SpringState } from "@/motion/spring";
import { ERAS } from "@/theme/eras";
import { cellChip, chromeState, cursorLabel, type ChromeSnapshot } from "./chromeState";

/** Links and buttons: the ticks bracket the target's box. */
const LINK = "a[href], button, summary, [role='button'], [role='link']";
/** Fields keep the native cursor. */
const FIELD = "input, textarea, select, [contenteditable='true'], [contenteditable='']";
/** Elements that are text even with no text of their own at the pointer. */
const TEXT = "p, h1, h2, h3, h4, h5, h6, li, blockquote, figcaption, dt, dd, pre, code, td, th, time";

/** The idle ticks sit on the corners of a box this wide (CSS px), 10 px apart. */
const IDLE = 10;
/** A cell turns the box a quarter turn on its corner. */
const CELL_BOX = 20;
const CELL_TURN = 45;
/** How much of the box a press keeps. */
const PRESS = 0.6;
/** Room the brackets keep round a link (CSS px). */
const BRACKET_PAD = 4;

function ownText(el: Element): boolean {
  for (const node of el.childNodes) if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) return true;
  return false;
}

type Mode = "idle" | "link" | "cell" | "native";

/**
 * The custom cursor: a 4 px dot at the exact pointer position and four ticks that
 * trail it on a spring. Over a link or button the ticks open to bracket its box;
 * over a cube cell they turn 45 degrees and the label reads `KILL 05` (`OPEN 05`
 * once killed, `DRAG` while orbiting, nothing over a hollow cell), over the era's chip, `03 · SQUARE ENIX · 2018–25`,
 * in its colour, the colour the cell takes (#28); a press
 * contracts them. The native cursor stays over text and fields.
 *
 * Fine pointers that can hover, with motion allowed, only; elsewhere this is inert markup. It is
 * `pointer-events: none` and `aria-hidden`, so it never intercepts a click.
 */
export function Cursor() {
  const root = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLSpanElement>(null);
  const label = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const rootEl = root.current;
    const dotEl = dot.current;
    const boxEl = box.current;
    const labelEl = label.current;
    if (!rootEl || !dotEl || !boxEl || !labelEl) return;
    const html = document.documentElement;
    const fine = matchMedia("(pointer: fine) and (hover: hover)");
    const calm = matchMedia("(prefers-reduced-motion: no-preference)");

    const sx: SpringState = { value: 0, velocity: 0 };
    const sy: SpringState = { value: 0, velocity: 0 };
    const sw: SpringState = { value: IDLE, velocity: 0 };
    const sh: SpringState = { value: IDLE, velocity: 0 };
    const sr: SpringState = { value: 0, velocity: 0 };
    let pointer: { x: number; y: number } | null = null;
    let link: Element | null = null;
    let mode: Mode = "idle";
    let pressed = false;
    let frame = 0;
    let last = 0;
    let state: ChromeSnapshot = chromeState.get();

    const targets = () => {
      const scale = pressed ? PRESS : 1;
      if (mode === "link" && link) {
        const r = link.getBoundingClientRect();
        const pad = pressed ? 0 : BRACKET_PAD;
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width + pad * 2, h: r.height + pad * 2, r: 0 };
      }
      const at = pointer ?? { x: 0, y: 0 };
      if (mode === "cell") return { x: at.x, y: at.y, w: CELL_BOX * scale, h: CELL_BOX * scale, r: CELL_TURN };
      return { x: at.x, y: at.y, w: IDLE * scale, h: IDLE * scale, r: 0 };
    };

    const draw = (now: number) => {
      frame = 0;
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
      last = now;
      const t = targets();
      const moving = [
        stepSpring(sx, t.x, dt, SNAPPY),
        stepSpring(sy, t.y, dt, SNAPPY),
        stepSpring(sw, t.w, dt, SNAPPY),
        stepSpring(sh, t.h, dt, SNAPPY),
        stepSpring(sr, t.r, dt, SNAPPY),
      ].some(Boolean);
      boxEl.style.setProperty("--bw", `${sw.value.toFixed(2)}px`);
      boxEl.style.setProperty("--bh", `${sh.value.toFixed(2)}px`);
      boxEl.style.transform = `translate3d(${sx.value.toFixed(2)}px, ${sy.value.toFixed(2)}px, 0) rotate(${sr.value.toFixed(2)}deg)`;
      labelEl.style.transform = `translate3d(${(sx.value + 14).toFixed(2)}px, ${(sy.value + 14).toFixed(2)}px, 0)`;
      // Stops once the springs settle, even on a link; scroll and resize wake it (a bracketed link can move).
      if (moving) frame = requestAnimationFrame(draw);
      else last = 0;
    };
    const wake = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };

    let paintedMode: Mode | "" = "";
    let paintedLabel: string | null = null;
    let paintedNative = false;
    const paint = () => {
      if (mode !== paintedMode) {
        paintedMode = mode;
        rootEl.dataset.mode = mode;
      }
      // The label belongs to the cell state only.
      const text = mode === "cell" ? cursorLabel(site.chrome.cursor, state) : null;
      const chip = text !== null && state.cell && !state.dragging ? cellChip(state.cell.index, site.roles.present) : null;
      const key = text === null ? null : `${text}|${chip?.text ?? ""}`;
      if (key !== paintedLabel) {
        paintedLabel = key;
        labelEl.textContent = text ?? "";
        if (chip) {
          const line = document.createElement("span");
          line.className = "pk-cursor__chip mx-[-5px] mt-[4px] mb-[-3px] block bg-[rgb(7_8_10/0.86)] py-[3px] pr-[5px] pl-[4px]";
          line.textContent = chip.text;
          line.style.setProperty("--chip", ERAS[chip.era].dot);
          labelEl.append(line);
        }
        labelEl.hidden = text === null;
      }
      const native = mode === "native";
      if (native !== paintedNative) {
        paintedNative = native;
        if (native) html.dataset.cursorNative = "";
        else delete html.dataset.cursorNative;
      }
    };

    const classify = (target: EventTarget | null) => {
      const el = target instanceof Element ? target : null;
      link = null;
      if (!el) {
        mode = "idle";
      } else if (el.closest(FIELD)) {
        mode = "native";
      } else if ((link = el.closest(LINK))) {
        mode = "link";
      } else if (el.matches(TEXT) || el.closest(TEXT) || ownText(el)) {
        mode = "native";
      } else {
        mode = state.cell || state.dragging ? "cell" : "idle";
      }
      if (state.dragging && mode !== "native") mode = "cell";
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const first = pointer === null;
      pointer = { x: event.clientX, y: event.clientY };
      dotEl.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0)`;
      if (first) {
        sx.value = event.clientX;
        sy.value = event.clientY;
        rootEl.dataset.visible = "";
      }
      classify(event.target);
      paint();
      wake();
    };
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || event.pointerType === "touch") return;
      pressed = true;
      wake();
    };
    const onUp = () => {
      pressed = false;
      wake();
    };
    const onLeave = () => {
      pointer = null;
      link = null;
      mode = "idle";
      paint();
      delete rootEl.dataset.visible;
    };
    const onState = (next: ChromeSnapshot) => {
      state = next;
      if (mode === "idle" || mode === "cell") mode = next.cell || next.dragging ? "cell" : "idle";
      paint();
      wake();
    };
    const onLayout = () => {
      if (mode === "link") wake();
    };

    let on = false;
    let off = () => {};
    const enable = () => {
      if (on) return;
      on = true;
      html.dataset.cursor = "on";
      window.addEventListener("pointermove", onMove, { passive: true });
      window.addEventListener("pointerdown", onDown, { passive: true });
      window.addEventListener("pointerup", onUp, { passive: true });
      window.addEventListener("pointercancel", onUp, { passive: true });
      window.addEventListener("blur", onLeave);
      window.addEventListener("scroll", onLayout, { passive: true });
      window.addEventListener("resize", onLayout, { passive: true });
      html.addEventListener("pointerleave", onLeave);
      const unsubscribe = chromeState.subscribe(onState);
      off = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerdown", onDown);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        window.removeEventListener("blur", onLeave);
        window.removeEventListener("scroll", onLayout);
        window.removeEventListener("resize", onLayout);
        html.removeEventListener("pointerleave", onLeave);
        unsubscribe();
        cancelAnimationFrame(frame);
        frame = 0;
        onLeave();
        delete html.dataset.cursor;
        on = false;
      };
    };
    const sync = () => {
      if (fine.matches && calm.matches) enable();
      else off();
    };
    sync();
    fine.addEventListener("change", sync);
    calm.addEventListener("change", sync);
    return () => {
      fine.removeEventListener("change", sync);
      calm.removeEventListener("change", sync);
      off();
    };
  }, []);

  return (
    <div
      ref={root}
      aria-hidden="true"
      className="pk-cursor pointer-events-none fixed inset-[0_auto_auto_0] z-[120] hidden text-ink opacity-0 transition-[opacity] duration-(--pk-dur-2) ease-(--pk-ease-out) data-visible:not-data-[mode=native]:opacity-100"
    >
      <span ref={dot} className="pk-cursor__dot absolute top-[-2px] left-[-2px] h-[4px] w-[4px] rounded-[50%] will-change-transform" />
      <span
        ref={box}
        className="pk-cursor__box absolute top-0 left-0 h-0 w-0 transition-[color] duration-(--pk-dur-2) ease-(--pk-ease-out) will-change-transform"
      >
        <i className="pk-cursor__tick pk-cursor__tick--tl absolute top-0 left-0 h-[5px] w-[5px]" />
        <i className="pk-cursor__tick pk-cursor__tick--tr absolute top-0 left-0 h-[5px] w-[5px]" />
        <i className="pk-cursor__tick pk-cursor__tick--bl absolute top-0 left-0 h-[5px] w-[5px]" />
        <i className="pk-cursor__tick pk-cursor__tick--br absolute top-0 left-0 h-[5px] w-[5px]" />
      </span>
      <span
        ref={label}
        hidden
        className="pk-cursor__label absolute top-0 left-0 px-[5px] py-[3px] font-mono text-[10px] leading-none tracking-[0.1em] whitespace-nowrap uppercase will-change-transform"
      />
    </div>
  );
}
