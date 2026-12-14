/**
 * The ground under the fixed chrome, and the ink that reads on it. Work's light eras sit on their own
 * grounds and are reached through corridors that ramp from the dark ground (a dawn) and back (a dusk);
 * the header, the registration crosses, the ruler and the readout follow. This is script, not WebGL, so
 * the css tier has it too.
 *
 * The pure part (`groundAt`, `chromeInks`) works on bands measured from the document; `watchGround`
 * measures them, follows the scroll and writes `--chrome-top`, `--chrome-mid`, `--chrome-bot`,
 * `--hdr-ground`, `--hdr-ink`, `--ro-ground` and `--ro-ink` on <html>.
 */
import type { ChapterId } from "@/content/career";
import { chromeState } from "@/components/chrome/chromeState";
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
/** The header's height, sampled at its top, middle and bottom. */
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
  /** Null on the plain ground: the readout keeps its own look there. */
  readout: { color: Rgb; ink: Hex } | null;
  /** The ground under the top, middle and bottom marks. */
  under: { top: Rgb; mid: Rgb; bot: Rgb };
}

/** Everything the chrome needs at scroll `y` in a viewport `h` tall. `readoutY` is the readout's centre in the viewport. */
export function chromeInks(bands: readonly Band[], scrollY: number, h: number, readoutY: number): ChromeInks {
  const g = (vy: number) => groundAt(bands, scrollY + vy);
  const ink = (gr: Ground) => inkOn(gr.color, BASE.ink, gr.ink);
  const [top, mid, bot] = [g(24), g(h / 2), g(h - 24)];
  const ro = g(readoutY);
  return {
    top: ink(top),
    mid: ink(mid),
    bot: ink(bot),
    header: plate([g(0), g(HEADER / 2), g(HEADER)], VEIL, BASE.ink),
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

const VARS = ["--chrome-top", "--chrome-mid", "--chrome-bot", "--hdr-ground", "--hdr-ink", "--ro-ground", "--ro-ink"] as const;

/**
 * Follows the scroll and keeps the chrome's colours in step with the ground under it. Returns a stop
 * function that puts the defaults back (another page has no bands).
 */
export function watchGround(root: HTMLElement = document.documentElement): () => void {
  let bands = measureBands();
  let frame = 0;
  // Compared with what <html> holds, not with what this watch wrote last: the watch of the page that left may have cleared
  // the values after this one wrote them (two watches overlap for a moment on a route change).
  const write = (name: string, value: string | null) => {
    if ((root.style.getPropertyValue(name) || null) === value) return;
    if (value === null) root.style.removeProperty(name);
    else root.style.setProperty(name, value);
  };
  const readout = () => {
    const el = document.querySelector(".pk-readout");
    const r = el?.getBoundingClientRect();
    return r && r.height > 0 ? r.top + r.height / 2 : window.innerHeight - 23;
  };
  const update = () => {
    frame = 0;
    const c = chromeInks(bands, window.scrollY, window.innerHeight, readout());
    write("--chrome-top", c.top);
    write("--chrome-mid", c.mid);
    write("--chrome-bot", c.bot);
    write("--hdr-ground", rgbToCss(c.header.color));
    write("--hdr-ink", c.header.ink);
    write("--ro-ground", c.readout ? rgbToCss(c.readout.color) : null);
    write("--ro-ink", c.readout ? c.readout.ink : null);
    const hudY = window.innerHeight - 23;
    const full = FULL_HUD.some((id) => {
      if (id === "work" && window.innerWidth < FULL_HUD_IN_WORK) return false;
      const r = document.getElementById(id)?.getBoundingClientRect();
      return !!r && r.top <= hudY && r.bottom > hudY;
    });
    if (root.dataset.hud !== (full ? "full" : "compact")) root.dataset.hud = full ? "full" : "compact";
    chromeState.setGround({ top: rgbToCss(c.under.top), mid: rgbToCss(c.under.mid), bot: rgbToCss(c.under.bot) });
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  const remeasure = () => {
    if (!watches.has(remeasure)) return; // stopped: a late font load or event changes nothing
    bands = measureBands();
    schedule();
  };
  const resized = typeof ResizeObserver === "function" ? new ResizeObserver(remeasure) : null;
  resized?.observe(document.body);
  watches.add(remeasure);
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", remeasure);
  window.addEventListener("pageshow", remeasure);
  document.fonts?.ready.then(remeasure);
  update();
  return () => {
    cancelAnimationFrame(frame);
    resized?.disconnect();
    watches.delete(remeasure);
    window.removeEventListener("pageshow", remeasure);
    window.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", remeasure);
    for (const name of VARS) write(name, null);
    delete root.dataset.hud;
    chromeState.setGround(null);
  };
}
