"use client";

import { useEffect, useRef } from "react";
import { site } from "@/content/site";
import { scramble } from "@/motion/tokens";
import { cellLine, chromeState, readoutParts, type ChromeSnapshot } from "./chromeState";

const copy = site.chrome.readout;
const initial = readoutParts(copy, chromeState.get());

/**
 * Bottom-right mono readout: `X 0412 Y 0233 · 27 CELLS · 03 KILLED`. The pointer
 * position follows the pointer, the intro counts `LOAD 12 / 27`, and over a solid
 * cell of the cube it scrambles to `CELL 05 LEDGER WALLET` over dur-3. All words
 * come from `site.chrome.readout`; the values come from `chromeState`. It writes the
 * DOM directly (it changes on every pointer move) and never takes a click.
 */
export function Readout() {
  const root = useRef<HTMLParagraphElement>(null);
  const main = useRef<HTMLSpanElement>(null);
  const cells = useRef<HTMLSpanElement>(null);
  const killed = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = { root: root.current, main: main.current, cells: cells.current, killed: killed.current };
    if (!el.root || !el.main || !el.cells || !el.killed) return;
    const { root: rootEl, main: mainEl, cells: cellsEl, killed: killedEl } = el;
    let cancelScramble = () => {};
    /** The cell the readout is showing (its index), or null for the idle line. */
    let shown: number | null = null;

    const write = (text: string) => {
      mainEl.textContent = text;
    };
    const render = (s: ChromeSnapshot) => {
      const cell = s.cell && s.cell.title !== null && s.loading === null ? s.cell : null;
      const parts = readoutParts(copy, s);
      if (cell) {
        if (shown !== cell.index) {
          cancelScramble();
          shown = cell.index;
          rootEl.dataset.mode = "cell";
          cancelScramble = scramble(cellLine(copy, cell), write);
        }
        return;
      }
      if (shown !== null) {
        cancelScramble();
        cancelScramble = () => {};
        shown = null;
      }
      delete rootEl.dataset.mode;
      write(parts.main);
      if (cellsEl.textContent !== parts.cells) cellsEl.textContent = parts.cells;
      if (killedEl.textContent !== parts.killed) killedEl.textContent = parts.killed;
      if (s.loading === null) delete rootEl.dataset.loading;
      else rootEl.dataset.loading = "";
    };

    // The pointer position, at most once a frame.
    let frame = 0;
    let at: { x: number; y: number } | null = null;
    const flush = () => {
      frame = 0;
      if (at) chromeState.setPointer(at.x, at.y);
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      at = { x: event.clientX, y: event.clientY };
      if (!frame) frame = requestAnimationFrame(flush);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    const off = chromeState.subscribe(render);
    render(chromeState.get());
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(frame);
      cancelScramble();
      off();
    };
  }, []);

  return (
    <p ref={root} aria-hidden="true" className="pk-chrome pk-readout">
      <span ref={main} className="pk-readout__main">{initial.main}</span>
      <span ref={cells} className="pk-readout__cells">{initial.cells}</span>
      <span ref={killed} className="pk-readout__killed">{initial.killed}</span>
    </p>
  );
}
