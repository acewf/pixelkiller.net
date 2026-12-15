"use client";

import { useEffect, useRef } from "react";
import { site } from "@/content/site";
import { scramble } from "@/motion/tokens";
import { cellLine, chromeState, readoutParts, type ChromeSnapshot } from "./chromeState";

const copy = site.chrome.readout;
const initial = readoutParts(copy, chromeState.get());

/**
 * Bottom-right mono readout: `X 0412 Y 0233 · 27 CELLS · 03 KILLED`, and in Work
 * `X 0412 Y 0233 · ERA 04 / 09 · GAMESYS · BUILD 072` (the build as the era stage draws it). The pointer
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
  const era = useRef<HTMLSpanElement>(null);
  const eraName = useRef<HTMLSpanElement>(null);
  const build = useRef<HTMLSpanElement>(null);
  const live = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = {
      root: root.current,
      main: main.current,
      cells: cells.current,
      killed: killed.current,
      era: era.current,
      eraName: eraName.current,
      build: build.current,
      live: live.current,
    };
    if (!el.root || !el.main || !el.cells || !el.killed || !el.era || !el.eraName || !el.build || !el.live) return;
    const { root: rootEl, main: mainEl, cells: cellsEl, killed: killedEl, era: eraEl, eraName: eraNameEl, build: buildEl, live: liveEl } = el;
    let cancelScramble = () => {};
    /** The cell the readout is showing (its index), or null for the idle line. */
    let shown: number | null = null;
    /** The notice the readout is showing (`COPIED`), or null. */
    let noticed: string | null = null;

    // The idle line stays in flow at a fixed size; the hovered cell and the loading count are written to an
    // overlay anchored at the right edge, so changing them moves nothing.
    const write = (text: string) => {
      liveEl.textContent = text;
    };
    const draw = (s: ChromeSnapshot) => {
      // A notice answers an action, so it shows over the cell and the idle line until it is cleared.
      if (s.notice) {
        if (noticed !== s.notice) {
          cancelScramble();
          noticed = s.notice;
          shown = null;
          rootEl.dataset.mode = "notice";
          cancelScramble = scramble(s.notice, write);
        }
        return;
      }
      if (noticed !== null) {
        noticed = null;
        cancelScramble();
        cancelScramble = () => {};
        write("");
        delete rootEl.dataset.mode;
      }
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
      if (s.loading !== null) {
        // The count goes to the overlay; the idle parts keep their text (and so their size), hidden by CSS.
        write(parts.main);
      } else {
        write("");
        const idle = readoutParts(copy, s);
        if (mainEl.textContent !== idle.main) mainEl.textContent = idle.main;
        if (cellsEl.textContent !== idle.cells) cellsEl.textContent = idle.cells;
        if (killedEl.textContent !== idle.killed) killedEl.textContent = idle.killed;
        if (eraEl.textContent !== idle.era) eraEl.textContent = idle.era;
        if (eraNameEl.textContent !== idle.eraName) eraNameEl.textContent = idle.eraName;
        if (buildEl.textContent !== idle.build) buildEl.textContent = idle.build;
        // In Work the era replaces the cell and kill counts (CSS hides the empty parts by this flag).
        if (idle.eraName) rootEl.dataset.inEra = "";
        else delete rootEl.dataset.inEra;
      }
      if (s.loading === null) delete rootEl.dataset.loading;
      else rootEl.dataset.loading = "";
    };
    // The chip carries `data-live` while the overlay shows (a cell, a notice, the loading count): it stays in view then,
    // even where it otherwise steps aside (chrome.css, at the end of the page).
    const chip = rootEl.parentElement;
    const render = (s: ChromeSnapshot) => {
      draw(s);
      chip?.toggleAttribute("data-live", rootEl.dataset.mode !== undefined || rootEl.dataset.loading !== undefined);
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
    <p ref={root} aria-hidden="true" className="pk-readout relative flex gap-[14px] font-mono text-[11px] leading-none tracking-[0.1em] whitespace-nowrap uppercase motion-safe:animate-[pk-fade_var(--pk-dur-4)_var(--pk-ease-out)_calc(var(--pk-stagger)*6)_both]">
      <span ref={main} className="pk-readout__main max-wide:hidden">{initial.main}</span>
      <span ref={cells} className="pk-readout__cells max-wide:hidden">{initial.cells}</span>
      <span ref={killed} className="pk-readout__killed">{initial.killed}</span>
      <span ref={era} className="pk-readout__era">{initial.era}</span>
      <span ref={eraName} className="pk-readout__era-name max-wide:hidden!">{initial.eraName}</span>
      <span ref={build} className="pk-readout__build max-wide:hidden!">{initial.build}</span>
      <span ref={live} className="pk-readout__live invisible absolute top-0 right-0 max-w-[calc(100vw-100px)] overflow-hidden text-ellipsis max-wide:hidden" />
    </p>
  );
}
