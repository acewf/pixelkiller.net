/**
 * The html-in-canvas stage (hic tier): the pixel-kill curtain, carrying the real page.
 *
 * One transparent, click-through `<canvas content="drawable">` fixed over the page, the same canvas
 * the overlay tier uses, but its voxels carry the page's own pixels:
 *
 * - `cover` snapshots the page that is leaving into texture slot A and plays `kill`: the real page's
 *   pixels become voxels that radiate from the click point, over an opaque ground, so the page below
 *   is hidden from the first frame (the grid at rest is the page, pixel for pixel);
 * - the closed curtain is that ground, held as a still frame while the route swaps behind it;
 * - `uncover` waits for the incoming page to paint, snapshots it into slot B and plays `assemble`:
 *   the new page builds itself out of voxels, and the last frame is the page, so clearing the canvas
 *   shows the real DOM with no jump. `dir` -1 (Back) reverses both, as in the flat curtain;
 * - reduced motion: a 400 ms dither, the cells swapping to the ground and back with the page's pixels.
 *
 * How the page gets into a texture. The real DOM is never moved into the canvas: React and the router
 * own those nodes, and reparenting them breaks the next commit (and costs the page its scroll, its
 * `position: fixed` layers and a full relayout). Instead, for the instant a snapshot is taken, a
 * clone of the page's interactive subtree is laid out inside a `drawable` child of the canvas, one
 * viewport tall and offset by the scroll position; `texElementSubImage2D` reads it, and the clone is
 * removed in the same paint event. The clone is `inert` and `aria-hidden`, so the accessibility tree
 * and focus never see it, the real page stays live, selectable and focusable underneath, and between
 * transitions the canvas holds no children and draws nothing: zero frames when idle. (Canvases in the
 * subtree, the cube included, cannot be cloned; their pixels are copied into the clone's canvases.)
 *
 * Why a snapshot, not a page that lives in the canvas. Holding the whole page in a drawable canvas full time
 * means every scroll frame goes main thread, paint, texture upload and mips (gotcha 10 in public/lab/HTML-IN-CANVAS.md:
 * threaded scrolling is future work in the explainer). Measured here on the home page, Chrome 158, 1440x900, headless with
 * vsync and the frame cap off, 400 scroll frames: scrolling the window costs 0.25 ms a frame on average (p95 0.6 ms);
 * the same page scrolled inside a drawable canvas with an upload and mips per paint costs 1.8 ms (p95 2.9 ms), about seven
 * times as much, and it is bound to the main thread. The page's nodes would also have to move under the canvas, which React
 * and the router do not allow. The snapshot costs a clone and one extra layout for a moment (20-175 ms from the click to the
 * first voxel at 1440 wide at 2x, 8-67 ms at 390 wide at 3x) and nothing at all the rest of the time.
 *
 * The paint event is the clock. Everything that touches a snapshot runs inside `paint`, and DOM
 * changes made there show next frame, so the stage waits for the paint whose `changedElements`
 * names the new drawable before it uploads (never the one before it). While a run plays the
 * `paint` handler draws a frame and `requestPaint()` asks for the next; with nothing running there
 * is no handler, no request and no frame.
 *
 * A lost context never strands the page: every pending call resolves at once and the transition
 * becomes a cut. Imported only by stages/hic.ts. The literal below marks the chunk (e2e checks that
 * no other tier downloads it).
 */
import { createPixelKill, type PixelKill } from "../renderers/pixelKill";
import { texturedKit } from "../renderers/pixelKillTextured";
import { readScenePalette } from "./palette";
import type { Rgb } from "./types";
import type { CurtainDriver, CurtainOptions } from "./overlayStage";

export const HTML_STAGE_MARKER = "pk-html-stage";

/** Own attribute set (see OVERLAY_ATTRIBUTES): transparent and premultiplied, with a depth buffer. */
const HTML_ATTRIBUTES: WebGLContextAttributes = {
  alpha: true,
  antialias: false,
  depth: true,
  stencil: false,
  premultipliedAlpha: true,
  failIfMajorPerformanceCaveat: true,
};

/** The snapshot is text: it keeps up to this many device pixels per CSS pixel. */
const MAX_DPR = 2;
/** A snapshot whose paint has not reported by now is given up on: the transition becomes a cut. */
const SNAPSHOT_TIMEOUT = 600;
/** The incoming page's cube scene mounts when the browser is idle; the assemble waits this long for it, no longer. */
const CUBE_WAIT = 500;
/** A run's paint loop that has drawn nothing for this long (ms) is taken over by animation frames. */
const STALL = 60;
/** The assemble never plays for less than this, whatever the snapshot ate of the time left. */
export const ASSEMBLE_FLOOR = 240;

/** The mip level whose texel averages one voxel cell (`cell` CSS pixels, `dpr` texture pixels per CSS pixel). */
export function mipLevel(cell: number, dpr: number): number {
  return Math.max(0, Math.log2(Math.max(1, cell * dpr)));
}

/** How long the assemble plays: what is left of the time it was given, down to a floor. */
export function assembleMs(given: number, elapsed: number, floor = ASSEMBLE_FLOOR): number {
  return Math.max(given - elapsed, Math.min(floor, given));
}

/** Share of cells showing the page in the dither: it leaves with the cover and returns with the uncover. */
export function ditherShare(half: "cover" | "uncover", progress: number): number {
  return half === "cover" ? 1 - progress : progress;
}

/**
 * Resolves once the page's cube canvas has a scene (or has given up on one), plus two frames for its first
 * draw: a home page that has only just been rendered mounts its scene when the browser is idle, and the
 * snapshot would otherwise assemble without the cube and have it appear afterwards. Resolves at once for
 * a page with no cube, or one whose scene is already up.
 */
function cubeReady(): Promise<void> {
  return new Promise((resolve) => {
    const stage = document.querySelector<HTMLElement>("canvas.pk-stage");
    if (!stage || stage.dataset.stage !== "pending") return resolve();
    const watch = new MutationObserver(() => {
      if (stage.dataset.stage !== "pending") done();
    });
    const timer = window.setTimeout(done, CUBE_WAIT);
    function done() {
      window.clearTimeout(timer);
      watch.disconnect();
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }
    watch.observe(stage, { attributes: true, attributeFilter: ["data-stage"] });
  });
}

/** Layers outside the page that are drawn over the canvas anyway (the chrome, the announcer) or are not the page. */
const SKIP = "script, canvas, next-route-announcer, [aria-hidden='true'], [data-pk-keep]";
/** Computed properties the clone's container takes from <body> (the type and the colour the page inherits). */
const BODY_STYLE = ["color", "font-family", "font-size", "font-weight", "line-height", "letter-spacing", "font-feature-settings", "font-variation-settings", "text-rendering"] as const;

/**
 * Attributes the page's scripts (and its tests) look elements up by, and that no style depends on: the copy drops them,
 * so a query for the page's heading or a plan square finds the real one, never the snapshot's, in the frames it exists.
 */
const HOOKS = ["data-panel-heading", "data-plan-cell", "data-return", "data-transition-link", "data-event"] as const;
const HOOK_SELECTOR = HOOKS.map((name) => `[${name}]`).join(",");

export interface HtmlStage {
  readonly driver: CurtainDriver;
  dispose(): void;
}

interface Slot {
  texture: WebGLTexture;
  width: number;
  height: number;
}

/** True where this browser really has the API the stage needs (the tier probe checked the same names). */
const supported = (canvas: HTMLCanvasElement) =>
  "content" in canvas && "requestPaint" in canvas && "updateElementGeometry" in canvas && "getElementImageDefaultSize" in canvas;

/** Creates the canvas and the driver. Resolves null when WebGL2, html-in-canvas or the shaders are unavailable. */
export async function mountHtmlStage(): Promise<HtmlStage | null> {
  const canvas = document.createElement("canvas");
  if (!supported(canvas)) return null;
  canvas.className = `pk-curtain ${HTML_STAGE_MARKER}`;
  canvas.setAttribute("content", "drawable");
  canvas.setAttribute("aria-hidden", "true");
  canvas.dataset.state = "idle";
  const gl = canvas.getContext("webgl2", HTML_ATTRIBUTES);
  if (!gl) return null;
  document.body.append(canvas);

  const root = document.documentElement;
  const abort = new AbortController();
  let disposed = false;
  let lost = false;
  let kill: PixelKill | null = null;
  let slots: { out: Slot; in: Slot } | null = null;
  /** The run in flight settles here (true: completed; false: cut). */
  let finish: ((completed: boolean) => void) | null = null;
  /** A snapshot waiting for its paint: resolve(false) cancels it. */
  let waiting: ((ok: boolean) => void) | null = null;
  /** The last frame drawn, so a resize can redraw it while the curtain is parked closed. */
  let parked: (() => void) | null = null;
  let dpr = 1;
  /** Bumped by every reset and every context loss: a call that started before one and is still waiting must not play. */
  let epoch = 0;
  /** The animation frame that watches a run's paint loop (see `play`); 0 when none runs. */
  let beat = 0;
  let leadTimer = 0;

  const palette = readScenePalette(root);
  const toneOf = (accent: boolean): Rgb => (accent ? palette.accent : palette.ink);

  const viewport = () => ({ width: Math.max(1, root.clientWidth), height: Math.max(1, root.clientHeight) });

  /** Sizes the backing store to the viewport. Assigning a size clears the canvas, so an unchanged size is left alone. */
  const size = (): boolean => {
    const { width, height } = viewport();
    dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const w = Math.max(1, Math.round(width * dpr));
    const h = Math.max(1, Math.round(height * dpr));
    if (canvas.width === w && canvas.height === h) return false;
    canvas.width = w;
    canvas.height = h;
    kill?.resize(width, height, dpr);
    return true;
  };

  const build = async () => {
    const next = await createPixelKill(gl, { ground: palette.ground, ink: palette.ink, accent: palette.accent }, abort.signal, texturedKit);
    if (!next || disposed || lost) {
      next?.dispose();
      return;
    }
    kill?.dispose();
    kill = next;
    slots = null;
    size();
    kill.resize(viewport().width, viewport().height, dpr);
  };
  let ready = build();

  const makeSlot = (): Slot => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return { texture, width: 0, height: 0 };
  };
  const ensureSlots = () => (slots ??= { out: makeSlot(), in: makeSlot() });

  // ---------------------------------------------------------------- the snapshot

  /** A copy of the page for the instant of a snapshot: one viewport of it, scrolled to where the visitor is. */
  const buildClone = (): HTMLElement => {
    const { width, height } = viewport();
    const body = document.body;
    const wrapper = document.createElement("div");
    wrapper.setAttribute("drawable", "");
    wrapper.setAttribute("aria-hidden", "true");
    wrapper.inert = true;
    Object.assign(wrapper.style, {
      position: "relative",
      width: `${width}px`,
      height: `${height}px`,
      overflow: "hidden",
      pointerEvents: "none",
    });
    const inner = document.createElement("div");
    // The copy shows the end state of the entrance animations and transitions it would otherwise restart (globals.css).
    inner.className = `${body.className} pk-snap`;
    const computed = getComputedStyle(body);
    for (const prop of BODY_STYLE) inner.style.setProperty(prop, computed.getPropertyValue(prop));
    Object.assign(inner.style, { position: "relative", top: `${-window.scrollY}px`, width: `${width}px`, minHeight: `${body.scrollHeight}px` });
    for (const child of body.children) {
      if (child === canvas || child.matches(SKIP)) continue;
      const original = child as HTMLElement;
      const copy = original.cloneNode(true) as HTMLElement;
      // Canvases (the cube) do not clone their pixels: copy them into the clone's canvases.
      const from = [...(original.matches("canvas") ? [original] : []), ...original.querySelectorAll("canvas")] as HTMLCanvasElement[];
      const to = [...(copy.matches("canvas") ? [copy] : []), ...copy.querySelectorAll("canvas")] as HTMLCanvasElement[];
      from.forEach((source, i) => {
        const target = to[i];
        if (!target || !source.width || !source.height) return;
        target.width = source.width;
        target.height = source.height;
        try {
          target.getContext("2d")?.drawImage(source, 0, 0);
        } catch {
          /* an unreadable canvas stays blank */
        }
      });
      for (const el of [copy, ...copy.querySelectorAll("[id]")]) el.removeAttribute("id");
      for (const el of [copy, ...copy.querySelectorAll(HOOK_SELECTOR)]) for (const name of HOOKS) el.removeAttribute(name);
      for (const el of copy.querySelectorAll("[inert]")) el.removeAttribute("inert");
      copy.removeAttribute("inert");
      inner.append(copy);
    }
    wrapper.append(inner);
    return wrapper;
  };

  /**
   * Lays the page out in a drawable child of the canvas, waits for the paint that reports it, uploads
   * it into `slot` and removes it. `onUploaded` runs inside that same paint event, so a frame drawn
   * there is on screen with the snapshot (no gap between the page and its voxels). Resolves false when
   * the snapshot could not be taken (a lost context, a timeout, a newer run).
   */
  const snapshot = (slot: Slot, onUploaded: () => void): Promise<boolean> =>
    new Promise((resolve) => {
      waiting?.(false);
      if (!kill || lost || disposed) return resolve(false);
      const t0 = performance.now();
      const wrapper = buildClone();
      const state = canvas.dataset.state;
      if (state === "idle") canvas.dataset.state = "snapshot";
      canvas.append(wrapper);
      if (size()) parked?.(); // the viewport changed since the last snapshot: the closed curtain is redrawn at the new size
      let timer = 0;
      const settle = (ok: boolean) => {
        window.clearTimeout(timer);
        canvas.onpaint = null;
        waiting = null;
        try {
          canvas.clearElementGeometry?.(wrapper);
        } catch {
          /* never had geometry */
        }
        wrapper.remove();
        if (canvas.dataset.state === "snapshot") canvas.dataset.state = "idle";
        resolve(ok);
      };
      waiting = settle;
      timer = window.setTimeout(() => settle(false), SNAPSHOT_TIMEOUT);
      canvas.onpaint = (event: Event) => {
        if (lost || disposed) return settle(false);
        const changed = (event as unknown as { changedElements?: Iterable<Element> }).changedElements;
        if (!changed || ![...changed].includes(wrapper)) {
          canvas.requestPaint(); // the layout has not reached the paint yet: ask again
          return;
        }
        try {
          // Hit testing and the accessibility bounds of the drawable (it is inert; this keeps them honest).
          canvas.updateElementGeometry(wrapper, { canvasTransform: new DOMMatrix() });
          const { width, height } = canvas.getElementImageDefaultSize(wrapper);
          gl.bindTexture(gl.TEXTURE_2D, slot.texture);
          if (width !== slot.width || height !== slot.height) {
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); // texElementSubImage2D does not allocate
            slot.width = width;
            slot.height = height;
          }
          gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, wrapper);
          gl.generateMipmap(gl.TEXTURE_2D);
          if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) return settle(false);
          performance.measure("pk-hic-snapshot", { start: t0, end: performance.now() }); // the click-to-first-voxel cost, in the trace
          onUploaded();
        } catch {
          return settle(false);
        }
        settle(true);
      };
      canvas.requestPaint();
    });

  // ---------------------------------------------------------------- playing a half

  const stop = (completed: boolean) => {
    window.clearTimeout(leadTimer);
    leadTimer = 0;
    waiting?.(false);
    canvas.onpaint = null;
    cancelAnimationFrame(beat);
    beat = 0;
    const done = finish;
    finish = null;
    done?.(completed);
  };

  const idle = () => {
    parked = null;
    window.clearTimeout(leadTimer);
    leadTimer = 0;
    canvas.onpaint = null;
    cancelAnimationFrame(beat);
    beat = 0;
    canvas.dataset.state = "idle";
    delete canvas.dataset.mode;
    delete canvas.dataset.dir;
    if (!lost) kill?.clear();
  };

  /** The frame of one half at `progress` (0 at the page, 1 at the ground). `cover`: the page leaves. `uncover`: it arrives. */
  const draw = (half: "cover" | "uncover", o: CurtainOptions, slot: Slot, progress: number) => {
    if (!kill) return;
    const covering = half === "cover";
    const frame = { dir: o.dir, origin: o.origin, tone: toneOf(o.accent), texture: slot.texture, mip: mipLevel(kill.cell, dpr), opaque: true } as const;
    if (o.dither) kill.draw({ ...frame, mode: "dither", progress, mix: ditherShare(half, progress) });
    else kill.draw({ ...frame, mode: covering ? "kill" : "assemble", progress });
  };

  /**
   * Snapshots the page into `slot` and plays the half over `ms`. The first frame is drawn inside the
   * paint event that uploaded the snapshot. `closed` is where the curtain rests: the ground.
   */
  const play = (half: "cover" | "uncover", o: CurtainOptions, slot: Slot, ms: (elapsed: number) => number): Promise<boolean> =>
    new Promise((resolve) => {
      stop(false); // a new run replaces the one in flight
      if (!kill || lost || disposed) return resolve(false);
      const began = performance.now();
      let startedAt = 0;
      let first = 0;
      let duration = o.duration;
      const run = (completed: boolean) => {
        if (completed && half === "cover") {
          kill?.fill();
          parked = () => kill?.fill();
          canvas.dataset.state = "closed";
        } else {
          idle();
        }
        resolve(completed);
      };
      finish = run;
      const frame = (now: number) => {
        const progress = Math.min(1, (now - startedAt) / duration);
        draw(half, o, slot, progress);
        return progress;
      };
      const begin = () => void snapshot(slot, () => {
        // Inside the uploading paint: the snapshot and its first frame land together.
        canvas.dataset.state = "running";
        canvas.dataset.mode = o.dither ? "dither" : "shatter";
        canvas.dataset.dir = String(o.dir);
        startedAt = performance.now();
        duration = Math.max(1, ms(startedAt - began));
        first = frame(startedAt);
      }).then((ok) => {
        if (finish !== run) return; // replaced meanwhile: the newer run owns the canvas
        if (!ok) {
          stop(false);
          return;
        }
        // The snapshot's paint is done; keep painting until the half is over: each `paint` draws a frame
        // and asks for the next.
        let drawn = performance.now();
        const next = () => {
          if (finish !== run) return;
          if (lost || disposed || !kill) return stop(false);
          drawn = performance.now();
          const progress = frame(drawn);
          if (progress >= 1) stop(true);
          else canvas.requestPaint();
        };
        canvas.onpaint = next;
        // The paint loop is the clock, so a loop that stops (a page the browser has throttled, a paint that never
        // comes) would hold the curtain. An animation frame watches it and draws the frame itself once a few have gone missing.
        const watch = () => {
          beat = 0;
          if (finish !== run) return;
          if (performance.now() - drawn > STALL) next();
          if (finish === run) beat = requestAnimationFrame(watch);
        };
        if (first >= 1) stop(true);
        else {
          canvas.requestPaint();
          beat = requestAnimationFrame(watch);
        }
      });
      // The cube scene's response to a kill plays on the live page first: the snapshot (and so the shattering
      // cube) is taken `lead` ms in, with the flash gone, the ring running and the light falling.
      const lead = half === "cover" ? Math.max(0, o.lead ?? 0) : 0;
      if (lead > 0) leadTimer = window.setTimeout(begin, lead);
      else begin();
    });

  // ---------------------------------------------------------------- context, resize, bfcache

  const onLost = (event: Event) => {
    event.preventDefault(); // lets the browser restore the context
    lost = true;
    epoch++;
    stop(false); // every pending cover/uncover resolves: the page is never left behind a curtain
    idle();
  };
  const onRestored = () => {
    lost = false;
    kill = null; // its objects, and the two slots, died with the old context
    slots = null;
    ready = build(); // a call that comes in before the shaders are linked again waits for them
  };
  const onResize = () => {
    if (!kill || lost) return;
    size();
    parked?.();
  };
  /** A page restored from the back-forward cache comes back with nothing in flight and its textures stale. */
  const onPageShow = (event: PageTransitionEvent) => {
    if (!event.persisted) return;
    stop(false);
    idle();
    if (!lost) size();
  };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  window.addEventListener("resize", onResize);
  window.addEventListener("pageshow", onPageShow);

  const driver: CurtainDriver = {
    async cover(o) {
      const asked = epoch;
      await ready;
      if (epoch !== asked) return false;
      return play("cover", o, ensureSlots().out, () => o.duration);
    },
    async uncover(o) {
      const asked = epoch;
      await ready;
      const began = performance.now();
      await cubeReady();
      if (epoch !== asked) return; // reset (or a lost context) while it waited: nothing to play
      const waited = performance.now() - began;
      const completed = await play("uncover", o, ensureSlots().in, (elapsed) => assembleMs(o.duration, elapsed + waited));
      if (!completed) idle();
    },
    close(o) {
      if (!kill || lost || disposed) return;
      stop(false);
      kill.fill();
      parked = () => kill?.fill();
      canvas.dataset.state = "closed";
      canvas.dataset.mode = o.dither ? "dither" : "shatter";
      canvas.dataset.dir = String(o.dir);
    },
    reset() {
      epoch++;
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
      window.removeEventListener("pageshow", onPageShow);
      kill?.dispose();
      kill = null;
      if (!gl.isContextLost()) {
        if (slots) {
          gl.deleteTexture(slots.out.texture);
          gl.deleteTexture(slots.in.texture);
        }
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
      canvas.remove();
    },
  };
}
