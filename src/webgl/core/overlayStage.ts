/**
 * The overlay stage: a transparent, click-through canvas fixed over the real DOM that plays
 * the pixel-kill curtain between pages. It draws only while a transition runs (a
 * requestAnimationFrame loop that stops the moment the curtain is closed or open) and
 * holds the closed curtain as a still frame while the route swaps underneath.
 *
 * In this tier the voxels cannot carry the page's pixels (that needs html-in-canvas), so
 * they are a curtain in the killed cell's colour: it closes over the page, the DOM swaps
 * behind it, and the curtain falls away. A lost GPU context never strands the page: every
 * pending call resolves at once and the transition becomes a cut.
 *
 * Imported only by the tier stages (stages/overlay.ts, and stages/hic.ts until the textured
 * stage replaces it).
 */
import { readScenePalette } from "./palette";
import type { Rgb } from "./types";
import { createPixelKill, type PixelKill } from "../renderers/pixelKill";

export interface CurtainOptions {
  /** Where the effect spreads from, in CSS pixels. */
  origin: readonly [number, number];
  /** 1 forward, -1 for Back. */
  dir: 1 | -1;
  /** Milliseconds for this half (closing or opening). */
  duration: number;
  /**
   * Cover only: the page stays live this many ms before the cover starts, so the cube scene's response to a
   * kill is seen. The driver resolves `lead + duration` after it is called.
   */
  lead?: number;
  /**
   * Cover only, and only from a driver with `overlaps`: called once the page is hidden behind an opaque first frame,
   * so the controller may swap the route while the cover is still playing.
   */
  onHidden?: () => void;
  /**
   * Uncover only: the absolute time (`performance.now()`) input returns. The driver fits the assemble inside it.
   * `duration` is what is left of it when the call is made.
   */
  deadline?: number;
  /** Uncover only: the earliest time the assemble may start (the cover is still making room for it). */
  notBefore?: number;
  /** The cell is the accent cell: the curtain takes the accent colour instead of the ink. */
  accent: boolean;
  /** Reduced motion: swap cells in hash order instead of flying voxels. */
  dither?: boolean;
}

/** What the transition controller drives. */
export interface CurtainDriver {
  /**
   * True for a driver that draws the new page over the old one while the old one is still leaving (the hic stage): the
   * controller then pushes the route when `cover` reports `onHidden`, and `uncover` is called while `cover` still plays.
   */
  readonly overlaps?: boolean;
  /** Closes the curtain. Resolves true once it covers the page, false if it had to be cut. */
  cover(options: CurtainOptions): Promise<boolean>;
  /** Opens it. Resolves when the page is clear (at once after a cut). */
  uncover(options: CurtainOptions): Promise<void>;
  /**
   * Shows the closed curtain immediately, before the next paint (Back arrived through the browser). After a `capture`, it
   * plays the shatter of the captured page for `duration` instead, as a link's Back does.
   */
  close(options: CurtainOptions): void;
  /**
   * Optional (the hic stage): copies the page as it is now, the moment the browser's Back or Forward is pressed and before
   * the router swaps it, and holds it as the first frame of a shatter for the `close` that follows. True when a copy is on
   * its way; a capture that no `close` claims is dropped.
   */
  capture?(): boolean;
  /** Stops any run and clears the canvas (a bfcache restore, a safety timeout). */
  reset(): void;
}

/**
 * Own attribute set: transparent and premultiplied over the page, with a depth buffer for the
 * voxels. A canvas keeps the attributes of its first getContext call, and this canvas is only
 * ever asked for these.
 */
export const OVERLAY_ATTRIBUTES: WebGLContextAttributes = {
  alpha: true,
  antialias: false,
  depth: true,
  stencil: false,
  premultipliedAlpha: true,
  failIfMajorPerformanceCaveat: true,
};

/** Cap on devicePixelRatio: the curtain is voxels, not text. */
const MAX_DPR = 1.5;

export interface OverlayStage {
  readonly driver: CurtainDriver;
  dispose(): void;
}

/** Creates the canvas and the driver. Resolves null when WebGL2 or the shaders are unavailable. */
export async function mountOverlayStage(): Promise<OverlayStage | null> {
  const canvas = document.createElement("canvas");
  canvas.className = "pk-curtain pointer-events-none fixed inset-0 z-60 h-full w-full data-[state=idle]:hidden";
  canvas.setAttribute("aria-hidden", "true");
  canvas.dataset.state = "idle";
  const gl = canvas.getContext("webgl2", OVERLAY_ATTRIBUTES);
  if (!gl) return null;
  document.body.append(canvas);

  const abort = new AbortController();
  let disposed = false;
  let lost = false;
  let kill: PixelKill | null = null;
  let raf = 0;
  let leadTimer = 0;
  /** Settles the run in flight (true: it completed; false: it was cut). */
  let finish: ((completed: boolean) => void) | null = null;
  /** The last frame drawn, so a resize can redraw it while the curtain is parked closed. */
  let parked: (() => void) | null = null;

  const palette = readScenePalette(document.documentElement);
  const toneOf = (accent: boolean): Rgb => (accent ? palette.accent : palette.ink);

  const size = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    kill?.resize(width, height, dpr);
  };

  const build = async () => {
    const next = await createPixelKill(gl, { ground: palette.ground, ink: palette.ink, accent: palette.accent }, abort.signal);
    if (!next || disposed || lost) {
      next?.dispose();
      return;
    }
    kill?.dispose();
    kill = next;
    size();
  };
  const ready = build();

  const stop = (completed: boolean) => {
    cancelAnimationFrame(raf);
    raf = 0;
    window.clearTimeout(leadTimer);
    leadTimer = 0;
    const done = finish;
    finish = null;
    done?.(completed);
  };

  const idle = () => {
    parked = null;
    canvas.dataset.state = "idle";
    if (!lost) kill?.clear();
  };

  /** Plays one half. `closed` is where progress reads 1: the end of a cover, the start of an uncover. */
  const play = (half: "cover" | "uncover", o: CurtainOptions): Promise<boolean> =>
    new Promise((resolve) => {
      stop(false); // a new run replaces the one in flight
      if (!kill || lost || disposed) {
        resolve(false);
        return;
      }
      const tone = toneOf(o.accent);
      const frame = (progress: number) => {
        if (!kill) return;
        const covering = half === "cover";
        if (o.dither) {
          kill.draw({ mode: "dither", progress, dir: o.dir, origin: o.origin, tone, mix: covering ? progress : 1 - progress });
        } else {
          kill.draw({ mode: covering ? "assemble" : "kill", progress, dir: o.dir, origin: o.origin, tone });
        }
      };
      let startedAt = 0;
      finish = (completed) => {
        if (completed && half === "cover") {
          frame(1);
          parked = () => frame(1);
          canvas.dataset.state = "closed";
        } else {
          idle();
        }
        resolve(completed);
      };
      const tick = (now: number) => {
        raf = 0;
        if (lost || disposed || !kill) return stop(false);
        const progress = Math.min(1, (now - startedAt) / o.duration);
        frame(progress);
        if (progress >= 1) stop(true);
        else raf = requestAnimationFrame(tick);
      };
      const begin = () => {
        leadTimer = 0;
        canvas.dataset.state = "running";
        startedAt = performance.now();
        raf = requestAnimationFrame(tick);
      };
      const lead = half === "cover" ? Math.max(0, o.lead ?? 0) : 0;
      if (lead > 0) leadTimer = window.setTimeout(begin, lead);
      else begin();
    });

  const onLost = (event: Event) => {
    event.preventDefault(); // lets the browser restore the context
    lost = true;
    stop(false); // every pending cover/uncover resolves: the page is never left behind a curtain
    idle();
  };
  const onRestored = () => {
    lost = false;
    kill = null; // its objects died with the old context
    void build();
  };
  const onResize = () => {
    if (!kill || lost) return;
    size();
    parked?.();
  };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  window.addEventListener("resize", onResize);

  const driver: CurtainDriver = {
    async cover(o) {
      await ready;
      return play("cover", o);
    },
    async uncover(o) {
      await ready;
      const completed = await play("uncover", o);
      if (!completed) idle();
    },
    close(o) {
      if (!kill || lost || disposed) return;
      stop(false);
      const tone = toneOf(o.accent);
      if (o.dither) kill.draw({ mode: "dither", progress: 1, dir: o.dir, origin: o.origin, tone, mix: 1 });
      else kill.draw({ mode: "assemble", progress: 1, dir: o.dir, origin: o.origin, tone });
      parked = () => driver.close(o);
      canvas.dataset.state = "closed";
    },
    reset() {
      stop(false);
      idle();
    },
  };

  await ready;
  if (!kill) {
    // The shaders failed: no curtain, every transition is a cut.
    canvas.remove();
    return null;
  }

  return {
    driver,
    dispose() {
      disposed = true;
      stop(false);
      abort.abort(lost ? "context-lost" : "disposed");
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      window.removeEventListener("resize", onResize);
      kill?.dispose();
      kill = null;
      if (!gl.isContextLost()) gl.getExtension("WEBGL_lose_context")?.loseContext();
      canvas.remove();
    },
  };
}
