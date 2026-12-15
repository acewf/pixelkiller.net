/**
 * The ground under the fixed chrome, and the ink that reads on it. Work's light eras sit on their own
 * grounds and are reached through corridors that ramp from the dark ground (a dawn) and back (a dusk);
 * the header, the registration crosses, the ruler and the readout follow. This is script, not WebGL, so
 * the css tier has it too.
 *
 * The pure part (`groundAt`, `chromeInks`) works on bands measured from the document; `watchGround`
 * measures them, follows the scroll and writes `--chrome-top`, `--chrome-mid`, `--chrome-bot`,
 * `--hdr-ground`, `--hdr-ink`, `--ro-ground` and `--ro-ink` on the elements that read them (`data-chrome-ink`), and
 * `data-plate` on the readout's chip while it sits on a plate of its own (and `data-veil` while the header's veil is
 * over a band: below 900px the chip sits on that veil).
 */
import type { ChapterId } from "@/content/career";
import { chromeState } from "@/components/chrome/chromeState";
import { frameScrollY } from "@/motion/frame";
import { BASE, contrast, ERAS, hexToRgb, RAMP_INSET, rampAt, rgbToCss, type Hex, type Rgb, type Stop } from "@/theme/eras";

/** A stretch of the document with a ground of its own: a light era's section, or a corridor's ramp. */
export type Band =
  | { top: number; bottom: number; kind: "solid"; color: Hex; ink: Hex }
  | { top: number; bottom: number; kind: "ramp"; dir: "dawn" | "dusk"; stops: readonly Stop[]; ink: Hex };

export interface Ground {
  color: Rgb;
  /** The ramp it sits on, and where: the veil may move along it to a tone the ink can read on. */
  ramp?: { stops: readonly Stop[]; t: number };
  /** The dark ink for this ground (a light era's ink); the light ink is the Signal ink. */
  ink: Hex;
  /** On the plain Signal ground, outside every band. */
  base: boolean;
}

/** AA for the chrome's text. */
export const MIN_CONTRAST = 4.5;
/** What `plate` aims for first: 0.4 of headroom over AA, so grain, rounding and the frame the plate lags a scroll by still read 4.5:1 on real pixels. */
const PLATE_TARGET = MIN_CONTRAST + 0.4;
/** The header's veil is this opaque; the rest is the ground under it. */
export const VEIL = 0.84;
/** The header's height from 900px up, sampled at its top, middle and bottom (below 900px it is taller: `watchGround` measures it). */
export const HEADER = 80;
/** The readout's light ink on a coloured plate (the Signal muted is too dim on the ramps' middle tones). */
export const READOUT_LIGHT: Hex = "#c9ccd0";

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** The ground at document position `y`. A ramp runs between 10% and 90% of its corridor, as its CSS gradient does. */
export function groundAt(bands: readonly Band[], y: number): Ground {
  for (const b of bands) {
    if (y < b.top || y >= b.bottom) continue;
    if (b.kind === "solid") return { color: hexToRgb(b.color), ink: b.ink, base: false };
    const f = (y - b.top) / (b.bottom - b.top);
    const along = b.dir === "dawn" ? f : 1 - f;
    const t = clamp01((along - RAMP_INSET) / (1 - 2 * RAMP_INSET));
    return { color: rampAt(b.stops, t), ramp: { stops: b.stops, t }, ink: b.ink, base: false };
  }
  return { color: hexToRgb(BASE.ground), ink: BASE.ink, base: true };
}

/** The better of two inks on a colour. */
export const inkOn = (c: Rgb, light: Hex, dark: Hex): Hex => (contrast(c, light) >= contrast(c, dark) ? light : dark);

const mix = (a: Rgb, b: Rgb, k: number): Rgb => [0, 1, 2].map((i) => a[i] * k + b[i] * (1 - k)) as unknown as Rgb;

/**
 * A plate (the header's veil, the readout's ground) and its ink, for the grounds under it. On a ramp, the
 * plate moves along the ramp to the nearest tone on which one ink reaches 4.5:1 over every sample (the
 * prototype's `safeT`), so it never sits on the few middle tones that neither ink can read on.
 */
export function plate(under: readonly Ground[], opacity: number, light: Hex): { color: Rgb; ink: Hex } {
  const at = under[Math.floor(under.length / 2)];
  const passes = (c: Rgb, min: number) => {
    const seen = under.map((g) => mix(c, g.color, opacity));
    for (const ink of [light, at.ink]) if (seen.every((s) => contrast(s, ink) >= min)) return ink;
    return null;
  };
  // The tone with headroom if the ramp has one near, else the nearest that just reaches AA.
  for (const min of [PLATE_TARGET, MIN_CONTRAST]) {
    const own = passes(at.color, min);
    if (own) return { color: at.color, ink: own };
    if (!at.ramp) continue;
    const { stops, t } = at.ramp;
    for (let step = 1; step <= 200; step++) {
      for (const s of [t - step * 0.005, t + step * 0.005]) {
        if (s < 0 || s > 1) continue;
        const c = rampAt(stops, s);
        const ink = passes(c, min);
        if (ink) return { color: c, ink };
      }
    }
  }
  return { color: at.color, ink: inkOn(at.color, light, at.ink) };
}

export interface ChromeInks {
  top: Hex;
  mid: Hex;
  bot: Hex;
  header: { color: Rgb; ink: Hex };
  /** Whether any of the header's samples is on a band: its veil is then not the plain Signal one. */
  headerOnBand: boolean;
  /** Null on the plain ground: the readout keeps its own look there. */
  readout: { color: Rgb; ink: Hex } | null;
  /** The ground under the top, middle and bottom marks. */
  under: { top: Rgb; mid: Rgb; bot: Rgb };
}

/** Everything the chrome needs at scroll `y` in a viewport `h` tall. `readoutY` is the readout's centre in the viewport. */
export function chromeInks(bands: readonly Band[], scrollY: number, h: number, readoutY: number, headerH: number = HEADER): ChromeInks {
  const g = (vy: number) => groundAt(bands, scrollY + vy);
  const ink = (gr: Ground) => inkOn(gr.color, BASE.ink, gr.ink);
  const [top, mid, bot] = [g(24), g(h / 2), g(h - 24)];
  const ro = g(readoutY);
  const header = [g(0), g(headerH / 2), g(headerH)];
  return {
    top: ink(top),
    mid: ink(mid),
    bot: ink(bot),
    header: plate(header, VEIL, BASE.ink),
    headerOnBand: header.some((s) => !s.base),
    readout: ro.base ? null : plate([ro], 1, READOUT_LIGHT),
    under: { top: top.color, mid: mid.color, bot: bot.color },
  };
}

/** A copy of a page inside a canvas (the hic stage's snapshot of the page that leaves or arrives) is not the page. */
const COPY = "canvas, [drawable]";

/** Reads the bands from the page: corridors that carry a ramp, and the light eras' sections. */
export function measureBands(doc: Document = document): Band[] {
  const y = window.scrollY;
  const bands: Band[] = [];
  for (const el of doc.querySelectorAll<HTMLElement>("[data-ramp][data-ramp-era]")) {
    if (el.closest(COPY)) continue;
    const era = ERAS[el.dataset.rampEra as ChapterId];
    const dir = el.dataset.ramp === "dusk" ? "dusk" : "dawn";
    if (!era?.ramps) continue;
    const r = el.getBoundingClientRect();
    bands.push({ top: r.top + y, bottom: r.bottom + y, kind: "ramp", dir, stops: era.ramps[dir], ink: era.ink });
  }
  for (const el of doc.querySelectorAll<HTMLElement>("section[data-era][data-light]")) {
    if (el.closest(COPY)) continue;
    const era = ERAS[el.dataset.era as ChapterId];
    if (!era) continue;
    const r = el.getBoundingClientRect();
    bands.push({ top: r.top + y, bottom: r.bottom + y, kind: "solid", color: era.tint, ink: era.ink });
  }
  return bands.sort((a, b) => a.top - b.top);
}

/** The watches running now: each measures the page again when asked (`remeasureGround`). */
const watches = new Set<() => void>();

/**
 * Measures the page again for every watch, and puts the chrome right for where it is. The transition controller calls it
 * whenever the page under the chrome may have changed with no resize: a route painted, a scroll put back, a transition
 * ended, a page restored from the back-forward cache.
 */
export function remeasureGround(): void {
  for (const remeasure of watches) remeasure();
}

/** Where the readout keeps its full line: the hero and Work's eras, whose text stands clear of the bottom right. Anywhere else (the sections' columns, a project page) it shrinks to the kill count and the sound toggle, so it sits over little of what is read. */
const FULL_HUD = ["top", "work"] as const;
/** Below this width the full line (500px) reaches the era's text column, so Work compacts too. */
const FULL_HUD_IN_WORK = 1280;
/** The readout's line sits this far above the viewport's bottom (where `data-hud` is decided, and the readout's centre when it has none). */
const HUD_LIFT = 23;

/** A place `data-hud` keeps the full line for, as document positions. */
export interface HudSpan {
  id: (typeof FULL_HUD)[number];
  top: number;
  bottom: number;
}

/** Whether the readout keeps its full line with its line at document position `y`, in a viewport `width` wide. */
export function hudFull(spans: readonly HudSpan[], y: number, width: number): boolean {
  return spans.some((s) => (s.id !== "work" || width >= FULL_HUD_IN_WORK) && s.top <= y && s.bottom > y);
}

/** The chip steps aside once its line is within this far above Contact's top: the last lines of Practices and the contact footer read as text of their own, and the chip would share their baseline. */
const END_LEAD = 96;

/** Whether the chip has reached the end of the page (Contact and the footer), with its line at document position `y`; `top` is Contact's top, or null on a page without one. */
export function hudEnd(top: number | null, y: number): boolean {
  return top !== null && y >= top - END_LEAD;
}

const VARS = ["--chrome-top", "--chrome-mid", "--chrome-bot", "--hdr-ground", "--hdr-ink", "--ro-ground", "--ro-ink"] as const;

/** The custom properties `watchGround` writes for `c`; null removes one, so the CSS falls back to its own look. */
export function chromeVars(c: ChromeInks): Record<(typeof VARS)[number], string | null> {
  return {
    "--chrome-top": c.top,
    "--chrome-mid": c.mid,
    "--chrome-bot": c.bot,
    "--hdr-ground": rgbToCss(c.header.color),
    "--hdr-ink": c.header.ink,
    "--ro-ground": c.readout ? rgbToCss(c.readout.color) : null,
    "--ro-ink": c.readout ? c.readout.ink : null,
  };
}

/**
 * The elements that read the chrome's custom properties (the header, the corner marks, the ruler, the readout's chip,
 * the era rail). The values are written on them, not on <html>: a property set on <html> invalidates the style of the
 * whole document, and the watch writes one on every frame of a corridor. Elsewhere they inherit the defaults on :root.
 */
const TARGETS = "[data-chrome-ink]";

/**
 * Follows the scroll and keeps the chrome's colours in step with the ground under it. Returns a stop
 * function that puts the defaults back (another page has no bands).
 *
 * Nothing it does on a frame reads layout: the bands, the full line's places and the readout's centre are document or
 * viewport positions measured when the page may have moved under the chrome (a resize, `remeasureGround`), and a
 * frame only compares them with the scroll.
 */
export function watchGround(root: HTMLElement = document.documentElement): () => void {
  let bands: Band[] = [];
  let spans: HudSpan[] = [];
  let targets: HTMLElement[] = [];
  let hud: HTMLElement | null = null;
  /** The readout, watched for a change of size (its `data-mode` and `data-loading` show parts the idle line hides). */
  let readoutEl: Element | null = null;
  let contactTop: number | null = null;
  let view = { w: 0, h: 0 };
  /** The fixed header's height, measured: 80px from 900px up, 88px below it. */
  let headerH = HEADER;
  /** The readout's centre in the viewport, or null until it is measured again (the chip changes size with `data-hud`). */
  let readoutY: number | null = null;
  /** What the last frame drew from: a frame on the same scroll, viewport and readout draws the same. */
  let drawn = "";
  let frame = 0;
  // Compared with what the element holds, not with what this watch wrote last: the watch of the page that left may have
  // cleared the values after this one wrote them (two watches overlap for a moment on a route change).
  const write = (el: HTMLElement, name: string, value: string | null) => {
    if ((el.style.getPropertyValue(name) || null) === value) return;
    if (value === null) el.style.removeProperty(name);
    else el.style.setProperty(name, value);
  };
  const measure = () => {
    bands = measureBands();
    const y = window.scrollY;
    spans = [];
    for (const id of FULL_HUD) {
      const r = document.getElementById(id)?.getBoundingClientRect();
      if (r) spans.push({ id, top: r.top + y, bottom: r.bottom + y });
    }
    const contact = document.getElementById("contact")?.getBoundingClientRect();
    contactTop = contact ? contact.top + y : null;
    targets = Array.from(document.querySelectorAll<HTMLElement>(TARGETS));
    hud = document.querySelector<HTMLElement>(".pk-hud");
    const ro = document.querySelector(".pk-readout");
    if (ro !== readoutEl) {
      if (readoutEl) sized?.unobserve(readoutEl);
      readoutEl = ro;
      if (ro) sized?.observe(ro);
    }
    view = { w: window.innerWidth, h: window.innerHeight };
    headerH = document.querySelector(".pk-header")?.getBoundingClientRect().height || HEADER;
    readoutY = null;
    drawn = "";
  };
  const readout = () => {
    const r = readoutEl?.getBoundingClientRect();
    return r && r.height > 0 ? r.top + r.height / 2 : view.h - HUD_LIFT;
  };
  const update = () => {
    frame = 0;
    readoutY ??= readout();
    // Read once a frame for every reader (motion/frame): read here, after the era stage had written, it restyled the
    // page again before the frame's own pass.
    const scrollY = frameScrollY();
    const key = `${scrollY} ${view.h} ${readoutY}`;
    if (key === drawn) return;
    drawn = key;
    const c = chromeInks(bands, scrollY, view.h, readoutY, headerH);
    const vars = chromeVars(c);
    for (const el of targets) for (const name of VARS) write(el, name, vars[name]);
    if (hud) {
      hud.toggleAttribute("data-plate", c.readout !== null);
      hud.toggleAttribute("data-veil", c.headerOnBand);
      hud.toggleAttribute("data-end", hudEnd(contactTop, scrollY + view.h - HUD_LIFT));
    }
    const mode = hudFull(spans, scrollY + view.h - HUD_LIFT, view.w) ? "full" : "compact";
    if (root.dataset.hud !== mode) {
      root.dataset.hud = mode;
      readoutY = null; // the chip changed size: its centre is read again next frame
      drawn = "";
      schedule();
    }
    chromeState.setGround({ top: rgbToCss(c.under.top), mid: rgbToCss(c.under.mid), bot: rgbToCss(c.under.bot) });
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  const remeasure = () => {
    if (!watches.has(remeasure)) return; // stopped: a late font load or event changes nothing
    measure();
    schedule();
  };
  /** The readout changed size (a mode, the loading count, `data-hud`): its centre is read again on the next frame. */
  const resize = () => {
    if (!watches.has(remeasure)) return;
    readoutY = null;
    drawn = "";
    schedule();
  };
  const resized = typeof ResizeObserver === "function" ? new ResizeObserver(remeasure) : null;
  const sized = typeof ResizeObserver === "function" ? new ResizeObserver(resize) : null;
  resized?.observe(document.body);
  watches.add(remeasure);
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", remeasure);
  window.addEventListener("pageshow", remeasure);
  document.fonts?.ready.then(remeasure);
  measure();
  update();
  return () => {
    cancelAnimationFrame(frame);
    resized?.disconnect();
    sized?.disconnect();
    watches.delete(remeasure);
    window.removeEventListener("pageshow", remeasure);
    window.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", remeasure);
    for (const el of targets) for (const name of VARS) write(el, name, null);
    hud?.removeAttribute("data-plate");
    hud?.removeAttribute("data-end");
    hud?.removeAttribute("data-veil");
    delete root.dataset.hud;
    chromeState.setGround(null);
    // Two watches overlap for a moment on a route change: the one left puts back what this one just cleared.
    remeasureGround();
  };
}
