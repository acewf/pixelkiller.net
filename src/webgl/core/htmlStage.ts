/**
 * The html-in-canvas stage (hic tier): the pixel-kill curtain, carrying the real page.
 *
 * One transparent, click-through `<canvas content="drawable">` fixed over the page, the same canvas
 * the overlay tier uses, but its voxels carry the page's own pixels:
 *
 * - `cover` snapshots the page that is leaving into texture slot A and plays `kill`: the real page's
 *   pixels become voxels that radiate from the click point, over an opaque ground, so the page below
 *   is hidden from the first frame (the grid at rest is the page, pixel for pixel). Right after that first
 *   frame the driver reports `onHidden`, and the controller pushes the route while the shatter plays;
 * - `uncover` waits for the incoming page to paint, snapshots it into slot B and draws `assemble(B)` over
 *   `kill(A)` in the same frame, from about 500 ms (the spec's overlap), fitted to end just before input returns
 *   (`deadline`). The last frame is the page, so clearing the canvas shows the real DOM with no jump (the
 *   page's entrance animations are held at their first frame until then: globals.css). With no shatter under
 *   it (a browser Back, or a slow route) the assemble plays over the closed curtain, the ground, held as a still
 *   frame. `dir` -1 (Back) reverses both, as in the flat curtain;
 * - reduced motion: a 400 ms dither, the cells swapping to the ground and back with the page's pixels, one
 *   half after the other.
 *
 * How the page gets into a texture. The real DOM is never moved into the canvas: React and the router
 * own those nodes, and reparenting them breaks the next commit (and costs the page its scroll, its
 * `position: fixed` layers and a full relayout). Instead, for the instant a snapshot is taken, a
 * clone of the page's interactive subtree is laid out inside a `drawable` child of the canvas, one
 * viewport tall and offset by the scroll position; `texElementSubImage2D` reads it, and the clone is
 * removed in the same paint event. The clone is `inert` and `aria-hidden`, so the accessibility tree
 * and focus never see it, the real page stays live, selectable and focusable underneath, and between
 * transitions the canvas holds no children and draws nothing: zero frames when idle. (Canvases in the
 * subtree, the cube included, cannot be cloned; their pixels are copied into the clone's canvases. What is entirely
 * off screen is an empty box of the same height, and frames and media are empty boxes: copying them was most of what a
 * click waited for.)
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
import { ASSEMBLE_LEAD_IN, ASSEMBLE_SHOWN, createPixelKill, type PixelKill } from "../renderers/pixelKill";
import { MOBILE_WIDTH } from "../scene/camera";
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

/** The snapshot is text: it keeps up to this many device pixels per CSS pixel (less on a phone, per the spec). */
const MAX_DPR = 2;
const MAX_DPR_MOBILE = 1.5;
/** A snapshot whose paint has not reported by now is given up on: the transition becomes a cut. */
const SNAPSHOT_TIMEOUT = 600;
/** The incoming page's cube scene mounts as soon as the transition targets home; the snapshot waits this long for it, no longer. */
const CUBE_WAIT = 500;
/** A capture (the browser's Back) that no `close` has claimed by now is dropped. */
const CAPTURE_WAIT = 1000;
/** A run's paint loop that has drawn nothing for this long (ms) is taken over by animation frames. */
const STALL = 60;
/** The assemble never plays for less than this, whatever the snapshot ate of the time left. */
export const ASSEMBLE_FLOOR = 160;
/** The shatter never plays for less than this, whatever the snapshot ate of its time. */
export const COVER_FLOOR = 240;
/** The assemble ends this long (two frames) before the deadline, so its last frame is gone before input returns. */
export const END_GAP = 34;

/** The arriving page's title lands this long, plus `TITLE_SETTLE`, before the assemble ends, and shivers 2px meanwhile. */
export const TITLE_HOLD = 120;
/** ...then it is still for the last two frames, so the frame the canvas lets go on is the page. */
export const TITLE_SETTLE = 34;
/** A jitter step: a new shake every other frame. */
const JITTER_STEP = 33;
/** An assemble shorter than this has no time to hold its title. */
const HOLD_MIN = 400;

/**
 * The title's hold in the assemble at `elapsed` ms of `duration`: the share of the assemble by which its voxels have landed,
 * and a jitter seed while it shivers (0 before and after). Null when the assemble is too short to hold.
 */
export function titleHold(elapsed: number, duration: number): { from: number; jitter: number } | null {
  if (duration < HOLD_MIN) return null;
  const left = duration - elapsed;
  const shaking = left > TITLE_SETTLE && left <= TITLE_SETTLE + TITLE_HOLD;
  return { from: (duration - TITLE_HOLD - TITLE_SETTLE) / duration, jitter: shaking ? 1 + (Math.floor(elapsed / JITTER_STEP) % 997) : 0 };
}

/**
 * The shatter waits for the assemble. Past `HOLD_AT` of its progress (its voxels still have their size: a Back's recede is
 * front-loaded, and most of the page is gone by about 0.45), while the new page has not yet grown in (`ASSEMBLE_SHOWN`),
 * its clock runs at `HOLD_RATE`: the voxels hang in the air instead of leaving an empty ground between the pages. At most
 * `MAX_HOLD` ms, so a route that is slow still ends on the ground. The totals do not move: the assemble keeps its deadline.
 */
export const HOLD_AT = 0.3;
export const HOLD_RATE = 0.25;
export const MAX_HOLD = 400;

/** The shatter's held time (ms) once `waited` more ms have passed at `progress` with the new page not yet in: see HOLD_AT. */
export function holdLag(lag: number, waited: number, progress: number): number {
  if (progress <= HOLD_AT || waited <= 0) return lag;
  return Math.min(MAX_HOLD, lag + waited * (1 - HOLD_RATE));
}

/** The mip level whose texel averages one voxel cell (`cell` CSS pixels, `dpr` texture pixels per CSS pixel). */
export function mipLevel(cell: number, dpr: number): number {
  return Math.max(0, Math.log2(Math.max(1, cell * dpr)));
}

/** How long the shatter plays: what is left of the time it was given once the snapshot is taken, down to a floor. */
export function coverMs(given: number, snapshotMs: number, floor = COVER_FLOOR): number {
  return Math.max(given - snapshotMs, Math.min(floor, given));
}

/**
 * Where the assemble plays: it starts when its snapshot is in (`now`) but not before `notBefore` (the shatter
 * has not made room yet), and it ends `END_GAP` before the deadline (the moment input returns), down to a floor.
 */
export function assembleSpan(
  now: number,
  o: { notBefore?: number; deadline?: number; duration: number },
  floor = ASSEMBLE_FLOOR,
): { start: number; duration: number } {
  const start = Math.max(now, o.notBefore ?? now);
  const end = (o.deadline ?? now + o.duration) - END_GAP;
  return { start, duration: Math.max(end - start, Math.min(floor, o.duration)) };
}

/** Share of cells showing the page in the dither: it leaves with the cover and returns with the uncover. */
export function ditherShare(half: "cover" | "uncover", progress: number): number {
  return half === "cover" ? 1 - progress : progress;
}

/**
 * Resolves once the page's WebGL canvases, the cube's and the era stage's, have drawn their first frame
 * (`data-drawn`), or have given up on one (`off`, `lost`), or `CUBE_WAIT` has passed: a home page that has only just
 * been rendered mounts its scenes right away (a transition is under way), and the snapshot would otherwise assemble
 * without them and have them appear afterwards. Resolves at once for a page with neither, or whose scenes are up.
 *
 * The era stage marks itself drawn when it mounts with Work off screen, which is where a home page that is coming back
 * mounts (its scroll is put back after): with Work on screen by now, it is ready once it shows a frame (the director marks
 * it `data-shown` then). Otherwise Back assembles the era's text on the bare ground and the scene pops in when the canvas lets go.
 */
function cubeReady(): Promise<void> {
  return new Promise((resolve) => {
    const stages = [...document.querySelectorAll<HTMLElement>("canvas.pk-stage, canvas.pk-era-stage")];
    const work = document.getElementById("work")?.getBoundingClientRect();
    const workOnScreen = !!work && work.bottom > 0 && work.top < window.innerHeight;
    const shown = (s: HTMLElement) => !s.classList.contains("pk-era-stage") || !workOnScreen || s.hasAttribute("data-shown");
    const ready = () =>
      stages.every((s) => (s.dataset.drawn !== undefined && shown(s)) || s.dataset.stage === "off" || s.dataset.stage === "lost");
    if (ready()) return resolve();
    const done = () => {
      window.clearTimeout(timer);
      watch.disconnect();
      resolve();
    };
    const watch = new MutationObserver(() => ready() && done());
    const timer = window.setTimeout(done, CUBE_WAIT);
    for (const s of stages) watch.observe(s, { attributes: true, attributeFilter: ["data-drawn", "data-stage", "data-shown"] });
  });
}

/** Layers outside the page that are drawn over the canvas anyway (the chrome, the announcer) or are not the page. */
const SKIP = "script, canvas, next-route-announcer, [aria-hidden='true'], [data-pk-keep]";
/**
 * Computed properties the clone's container takes from <body> (the type and the colour the page inherits). Not
 * `line-height`: its computed value is resolved to pixels, and a copy that inherited `24px` instead of body's `1.5` set
 * every smaller line taller (the copied rows stood several pixels low). The copy is inside <body>, so it inherits the ratio.
 */
const BODY_STYLE = ["color", "font-family", "font-size", "font-weight", "letter-spacing", "font-feature-settings", "font-variation-settings", "text-rendering"] as const;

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

/** One half of a transition while it plays: the page that leaves (the shatter) or the one that arrives (the assemble). */
interface Layer {
  o: CurtainOptions;
  slot: Slot;
  /** `performance.now()` at progress 0 (the assemble may be held until the shatter has made room). */
  start: number;
  duration: number;
  /** An assemble with no shatter under it starts where the first voxel shows, not in the dead time before it. */
  bare: boolean;
  /** The assemble only: the arriving page's title on screen (CSS pixels: x, y, width, height), which lands early and holds. */
  title?: readonly [number, number, number, number] | null;
  /** The shatter only: ms its clock has been held for a late assemble (holdLag), and the frame that last counted it. */
  lag?: number;
  seen?: number;
}

/** A snapshot waiting for the paint that reports its clone. */
interface Pending {
  wrapper: HTMLElement;
  kind: "leaving" | "arriving";
  upload(): void;
  settle(ok: boolean): void;
}

/** The canvas of a browser that has the API: the members the stage calls are there. */
type HicCanvas = HTMLCanvasElement &
  Required<Pick<HTMLCanvasElement, "requestPaint" | "updateElementGeometry" | "getElementImageDefaultSize">>;

/** True where this browser really has the API the stage needs (the tier probe checked the same names). */
const supported = (canvas: HTMLCanvasElement): canvas is HicCanvas =>
  "content" in canvas && "requestPaint" in canvas && "updateElementGeometry" in canvas && "getElementImageDefaultSize" in canvas;

/** Media and embedded documents cannot be laid out inside a snapshot: the copy gets an empty box of their size. */
const HAZARDS = "iframe, video, audio, embed, object";
/** A radio group is the controls that share a `name` in a document: the copy's must not join the page's. */
const NAMED = "form, input, select, textarea, button, fieldset, output";

/** A box with the size and the margins of `el`, to stand in for what is not copied. */
function boxLike(el: Element): HTMLElement {
  const rect = el.getBoundingClientRect();
  const style = getComputedStyle(el);
  const box = document.createElement("div");
  Object.assign(box.style, {
    display: style.display.startsWith("inline") ? "inline-block" : "block",
    width: style.display.startsWith("inline") || style.position === "absolute" ? `${rect.width}px` : "auto",
    height: `${rect.height}px`,
    marginTop: style.marginTop,
    marginBottom: style.marginBottom,
    flex: "none",
  });
  return box;
}

const KEYFRAME_META = new Set(["offset", "computedOffset", "easing", "composite"]);
const kebab = (prop: string) => prop.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/**
 * A copy is not scrolled, so the scroll-driven animations in it (the rows' rise and fade, the reveals) do not show where
 * the visitor is: a copied row stood 24px low and faded, and the first frame of the shatter jumped. The elements they run
 * on keep, inline, the values they show now, and drop their animations. So do the ones a script started (the pressed row's
 * wind-up, transition.ts), which a clone does not carry at all, and the ones that loop, which have no end state for `pk-snap`
 * to show (Pkage's title steps its width on the beat: at its end state it wrapped on other words than the page). A script's
 * animation that holds its end (the wind-up) is copied at its end, not where it is: the copy is taken as it starts and drawn
 * as the shatter's first frame once it has played, so the row would spring back to full size there. `copy` is a fresh
 * `cloneNode(true)` of `original`.
 */
function freezeScrollDriven(original: HTMLElement, copy: HTMLElement): void {
  const live = (a: Animation) =>
    !(a.timeline instanceof DocumentTimeline) || !(a instanceof CSSAnimation || a instanceof CSSTransition) || a.effect?.getTiming().iterations === Infinity;
  const scrollDriven = original.getAnimations({ subtree: true }).filter((a) => a.timeline && live(a) && a.effect instanceof KeyframeEffect);
  if (!scrollDriven.length) return;
  const index = new Map<Element, number>([original, ...original.querySelectorAll("*")].map((el, i) => [el, i]));
  const copies = [copy, ...copy.querySelectorAll("*")];
  for (const animation of scrollDriven) {
    const effect = animation.effect as KeyframeEffect;
    const at = effect.target && !effect.pseudoElement ? index.get(effect.target) : undefined;
    const target = at === undefined ? null : (copies[at] as HTMLElement);
    if (!target || !effect.target) continue;
    const now = getComputedStyle(effect.target);
    const frames = effect.getKeyframes();
    const { fill, iterations } = effect.getTiming();
    const scripted = !(animation instanceof CSSAnimation || animation instanceof CSSTransition) && animation.timeline instanceof DocumentTimeline;
    const end = scripted && iterations !== Infinity && (fill === "forwards" || fill === "both") ? frames[frames.length - 1] : null;
    for (const frame of frames) {
      for (const prop of Object.keys(frame)) {
        if (KEYFRAME_META.has(prop)) continue;
        const held = end?.[prop];
        target.style.setProperty(kebab(prop), held != null ? String(held) : now.getPropertyValue(kebab(prop)));
      }
    }
    target.style.setProperty("animation", "none", "important");
  }
}

/** Marks the element the copy is aligned on, for the instant of a clone (see buildClone). */
const ANCHOR = "data-pk-anchor";

/** What a copy of the page is aligned on: the pressed row (the click's own target), else the first section on screen. */
function anchorOf(viewportHeight: number): Element | null {
  const onScreen = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.height > 0 && r.bottom > 0 && r.top < viewportHeight;
  };
  // The pressed element itself moves (its plan square drops 6px on a transition the copy skips), so the copy is aligned on
  // its parent, which the press leaves where it was (the plan square's li, the row's li).
  const pressed = [...document.querySelectorAll("[data-pk-press]")].find(onScreen);
  if (pressed) return pressed.parentElement ?? pressed;
  const main = document.querySelector("main");
  return main ? ([...main.children].find(onScreen) ?? null) : null;
}

/** A block that is entirely above or below the viewport and takes part in the flow, so an empty box of its height can stand in for it. */
function offscreen(el: Element, viewportHeight: number): boolean {
  const rect = el.getBoundingClientRect();
  if (rect.height <= 0 || (rect.bottom > 0 && rect.top < viewportHeight)) return false;
  const { position } = getComputedStyle(el);
  return position === "static" || position === "relative";
}

/** Creates the canvas and the driver. Resolves null when WebGL2, html-in-canvas or the shaders are unavailable. */
export async function mountHtmlStage(): Promise<HtmlStage | null> {
  const probe = document.createElement("canvas");
  if (!supported(probe)) return null;
  const canvas = probe;
  canvas.className = `pk-curtain pointer-events-none fixed inset-0 z-60 h-full w-full data-[state=idle]:hidden ${HTML_STAGE_MARKER}`;
  canvas.setAttribute("content", "drawable");
  canvas.setAttribute("aria-hidden", "true");
  canvas.dataset.state = "idle";
  const gl = canvas.getContext("webgl2", HTML_ATTRIBUTES);
  if (!gl || !gl.texElementSubImage2D) return null;
  document.body.append(canvas);

  const root = document.documentElement;
  const abort = new AbortController();
  let disposed = false;
  let lost = false;
  let kill: PixelKill | null = null;
  let slots: { out: Slot; in: Slot } | null = null;
  /** The page that is leaving, while it shatters; the page that is arriving, while it assembles. Both play in one frame. */
  let leaving: Layer | null = null;
  let arriving: Layer | null = null;
  /** The promises `cover` and `uncover` returned: they settle when their half has played (true) or was cut (false). */
  let settleCover: ((completed: boolean) => void) | null = null;
  let settleUncover: ((completed: boolean) => void) | null = null;
  /** A snapshot waiting for its paint: settle(false) cancels it. */
  let pending: Pending | null = null;
  /** The last frame drawn, so a resize can redraw it while the curtain is parked closed. */
  let parked: (() => void) | null = null;
  let dpr = 1;
  /** Bumped by every reset and every context loss: a call that started before one and is still waiting must not play. */
  let epoch = 0;
  /** Bumped when a cover (or an uncover) is replaced or cancelled: a snapshot still in flight for the old one must not play. */
  let coverId = 0;
  let uncoverId = 0;
  /** The animation frame that watches a run's paint loop; 0 when none runs. */
  let beat = 0;
  let leadTimer = 0;
  /** `performance.now()` of the last frame drawn. */
  let drawn = 0;
  /** The page the browser's Back is leaving, copied before the router swapped it: `close` plays its shatter. */
  let captured: { o: CurtainOptions | null; uploaded: boolean } | null = null;
  let captureTimer = 0;
  /** The leaving page as plain DOM, shown from the route swap until the paint that uploads its copy (see standIn). */
  let standInHost: HTMLElement | null = null;

  const palette = readScenePalette(root);
  const toneOf = (accent: boolean): Rgb => (accent ? palette.accent : palette.ink);

  const viewport = () => ({ width: Math.max(1, root.clientWidth), height: Math.max(1, root.clientHeight) });

  /** The page's title where it is on screen, grown by half a voxel so its edge cells count; null when it is not on screen. */
  const titleRect = (): Layer["title"] => {
    const box = document.querySelector("main h1")?.getBoundingClientRect();
    if (!box || !box.width || box.bottom <= 0 || box.top >= viewport().height) return null;
    const m = (kill?.cell ?? 0) / 2;
    return [box.left - m, box.top - m, box.width + 2 * m, box.height + 2 * m];
  };

  /** Sizes the backing store to the viewport. Assigning a size clears the canvas, so an unchanged size is left alone. */
  const size = (): boolean => {
    const { width, height } = viewport();
    dpr = Math.min(window.devicePixelRatio || 1, width < MOBILE_WIDTH ? MAX_DPR_MOBILE : MAX_DPR);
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

  /** Makes the copy of an element that is not drawn: no ids or lookup hooks, no names, nothing inert, no stale pixels. */
  const scrub = (copy: Element) => {
    for (const el of [copy, ...copy.querySelectorAll("[id]")]) el.removeAttribute("id");
    for (const el of [copy, ...copy.querySelectorAll(HOOK_SELECTOR)]) for (const name of HOOKS) el.removeAttribute(name);
    for (const el of [copy, ...copy.querySelectorAll("[name]")]) if (el.matches(NAMED)) el.removeAttribute("name");
    for (const el of copy.querySelectorAll("[inert]")) el.removeAttribute("inert");
    copy.removeAttribute("inert");
  };

  /**
   * A copy of `original` with its canvases' pixels, and a box where a frame or a media element was. `freeze`: the page that
   * leaves, whose scroll-driven animations show what the visitor sees (the page that arrives has only just been scrolled
   * into place, and its timelines may not have caught up: frozen, its rows would copy as invisible).
   */
  const deepCopy = (original: HTMLElement, freeze: boolean): HTMLElement => {
    if (original.matches(HAZARDS)) return boxLike(original);
    const copy = original.cloneNode(true) as HTMLElement;
    if (freeze) freezeScrollDriven(original, copy);
    // Canvases (the cube) do not clone their pixels: copy them into the clone's canvases.
    const from = [...(original.matches("canvas") ? [original] : []), ...original.querySelectorAll("canvas")] as HTMLCanvasElement[];
    const to = [...(copy.matches("canvas") ? [copy] : []), ...copy.querySelectorAll("canvas")] as HTMLCanvasElement[];
    from.forEach((source, i) => {
      const target = to[i];
      if (!target || !source.width || !source.height) return;
      target.width = source.width;
      target.height = source.height;
      // Its own paint container: a copied canvas that is not one is drawn at the wrong place in the snapshot (Chrome 158).
      // On a phone the docked era's model was drawn a box above its box, and the box clipped it away. A canvas has
      // nothing to clip, so nothing else changes.
      target.style.setProperty("contain", "paint");
      try {
        target.getContext("2d")?.drawImage(source, 0, 0);
      } catch {
        /* an unreadable canvas stays blank */
      }
    });
    const hazards = [...original.querySelectorAll(HAZARDS)];
    [...copy.querySelectorAll(HAZARDS)].forEach((el, i) => el.replaceWith(boxLike(hazards[i])));
    scrub(copy);
    return copy;
  };

  /**
   * The empty box that stands in for a section off screen, with copies of its fixed layers: those are on screen wherever their
   * section is. Work's era stage draws the floor, its grid and the cube's glow under the hero while Work is far below; without
   * it the assembled home page had a bare ground, and the floor popped in when the canvas let go.
   */
  const offscreenBox = (section: Element, freeze: boolean): HTMLElement => {
    const box = boxLike(section);
    for (const child of section.children) if (getComputedStyle(child).position === "fixed") box.append(deepCopy(child as HTMLElement, freeze));
    return box;
  };

  /**
   * A copy of the page for the instant of a snapshot: one viewport of it, scrolled to where the visitor is. `align`, called
   * once the copy is in the canvas, lays it out and moves it so the anchor (the pressed row, else the first section on
   * screen) sits where the real one does: the stand-ins for what is off screen do not always add up to the real flow, and a
   * first frame that jumps reads as a glitch, not as the kill.
   */
  const buildClone = (kind: Pending["kind"]): { wrapper: HTMLElement; align(): void } => {
    const { width, height } = viewport();
    const body = document.body;
    // A copy is never hovered: the hovered elements are marked for the copy's CSS (`[data-pk-hover]`, globals.css).
    const hovered = [...document.querySelectorAll(":hover")];
    for (const el of hovered) el.setAttribute("data-pk-hover", "");
    const anchor = anchorOf(height);
    const anchorTop = anchor?.getBoundingClientRect().top ?? 0;
    anchor?.setAttribute(ANCHOR, "");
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
    // The copy would restart the page's entrance animations and transitions: the page that leaves shows their end
    // state, the page that arrives holds them at their first frame, as the real page does under the canvas (globals.css).
    inner.className = `${body.className} ${kind === "leaving" ? "pk-snap" : "pk-snap-in"}`;
    const computed = getComputedStyle(body);
    for (const prop of BODY_STYLE) inner.style.setProperty(prop, computed.getPropertyValue(prop));
    // `isolation`: the page's ground is the canvas's (body's background goes to the viewport), so the fixed scene canvases at
    // z-index -1 (the cube, the era stage: #28) draw over it. In the copy, body's ground is this div's own background, which
    // would cover them: isolated, the copied canvases paint over it and under the type, as on the page.
    Object.assign(inner.style, { position: "relative", isolation: "isolate", top: `${-window.scrollY}px`, width: `${width}px`, minHeight: `${body.scrollHeight}px` });
    for (const child of body.children) {
      if (child === canvas || child.matches(SKIP)) continue;
      const original = child as HTMLElement;
      // What is entirely off screen is never drawn: an empty box of its height stands in (the click would wait for the copy of
      // the whole page otherwise, and the Work list, the roles and the rest are far below the first viewport).
      if (offscreen(original, height)) inner.append(boxLike(original));
      else if (original.matches("main")) {
        const shell = original.cloneNode(false) as HTMLElement;
        scrub(shell);
        for (const section of original.children) shell.append(offscreen(section, height) ? offscreenBox(section, kind === "leaving") : deepCopy(section as HTMLElement, kind === "leaving"));
        inner.append(shell);
      } else inner.append(deepCopy(original, kind === "leaving"));
    }
    for (const el of hovered) el.removeAttribute("data-pk-hover");
    anchor?.removeAttribute(ANCHOR);
    wrapper.append(inner);
    const align = () => {
      const copy = inner.querySelector(`[${ANCHOR}]`);
      if (!copy) return;
      copy.removeAttribute(ANCHOR);
      const box = copy.getBoundingClientRect();
      if (!box.height) return; // not laid out: nothing to measure against
      const dy = box.top - wrapper.getBoundingClientRect().top - anchorTop;
      if (Math.abs(dy) >= 0.5 && Math.abs(dy) < height) inner.style.top = `${-window.scrollY - dy}px`;
    };
    return { wrapper, align };
  };

  /**
   * Lays the page out in a drawable child of the canvas, waits for the paint that reports it, uploads
   * it into `slot` and removes it. `onUploaded` runs inside that same paint event, so a frame drawn
   * there is on screen with the snapshot (no gap between the page and its voxels). Resolves false when
   * the snapshot could not be taken (a lost context, a timeout, a newer snapshot).
   */
  const snapshot = (slot: Slot, kind: Pending["kind"], onUploaded: () => void): Promise<boolean> =>
    new Promise((resolve) => {
      pending?.settle(false);
      if (!kill || lost || disposed) return resolve(false);
      const t0 = performance.now();
      const { wrapper, align } = buildClone(kind);
      performance.measure("pk-hic-clone", { start: t0, end: performance.now() }); // what building the copy costs, apart from the paint
      if (canvas.dataset.state === "idle") canvas.dataset.state = "snapshot";
      canvas.append(wrapper);
      align();
      if (size()) redraw(); // the viewport changed since the last snapshot: what is on screen is redrawn at the new size
      let timer = 0;
      const settle = (ok: boolean) => {
        window.clearTimeout(timer);
        if (pending?.settle === settle) pending = null;
        try {
          canvas.clearElementGeometry?.(wrapper);
        } catch {
          /* never had geometry */
        }
        wrapper.remove();
        if (canvas.dataset.state === "snapshot") canvas.dataset.state = "idle";
        resolve(ok);
      };
      const upload = () => {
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
          gl.texElementSubImage2D?.(gl.TEXTURE_2D, 0, 0, 0, wrapper);
          gl.generateMipmap(gl.TEXTURE_2D);
          if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) return settle(false);
          performance.measure("pk-hic-snapshot", { start: t0, end: performance.now() }); // the click-to-first-voxel cost, in the trace
          onUploaded();
        } catch {
          return settle(false);
        }
        settle(true);
      };
      pending = { wrapper, kind, upload, settle };
      timer = window.setTimeout(() => settle(false), SNAPSHOT_TIMEOUT);
      engage();
      canvas.requestPaint();
    });

  // ---------------------------------------------------------------- playing the halves

  const progressOf = (layer: Layer, now: number) => Math.min(1, Math.max(0, (now - layer.start - (layer.lag ?? 0)) / layer.duration));

  /**
   * Counts the time since the last frame into the shatter's held time, up to the moment the new page has grown in (HOLD_AT):
   * a long frame that crosses that moment is held only for its part before it, and lets go of the rest.
   */
  const hold = (now: number) => {
    const out = leaving;
    if (!out || out.o.dither) return;
    const shown = arriving ? arriving.start + ASSEMBLE_SHOWN * arriving.duration : Infinity;
    out.lag = holdLag(out.lag ?? 0, Math.min(now, shown) - (out.seen ?? now), progressOf(out, now));
    out.seen = now;
  };

  /**
   * One frame of what is playing. The shatter draws first, over an opaque ground; the assemble is drawn over it in the
   * same frame, depth-tested against it, so the new page's voxels arrive between the old page's as they fly away.
   * Reduced motion has one half at a time, a dither of the page's cells.
   */
  const render = (now: number) => {
    if (!kill) return;
    const out = leaving;
    const into = arriving;
    if (!out && !into) return;
    const mip = mipLevel(kill.cell, dpr);
    const frame = (layer: Layer) => ({ dir: layer.o.dir, origin: layer.o.origin, tone: toneOf(layer.o.accent), texture: layer.slot.texture, mip }) as const;
    if ((into ?? out)!.o.dither) {
      const layer = (into ?? out)!;
      const progress = progressOf(layer, now);
      kill.draw({ ...frame(layer), mode: "dither", progress, mix: ditherShare(into ? "uncover" : "cover", progress), opaque: true });
      return;
    }
    if (out) kill.draw({ ...frame(out), mode: "kill", progress: progressOf(out, now), opaque: true });
    else kill.fill();
    if (into) {
      const map = (p: number) => (into.bare ? ASSEMBLE_LEAD_IN + p * (1 - ASSEMBLE_LEAD_IN) : p);
      const hold = into.title ? titleHold(Math.max(0, now - into.start), into.duration) : null;
      kill.draw({
        ...frame(into),
        mode: "assemble",
        progress: map(progressOf(into, now)),
        hold: hold && into.title ? { rect: into.title, from: map(hold.from), jitter: hold.jitter } : undefined,
        opaque: true,
        over: !!out,
      });
    }
  };

  /** What is on screen, drawn again (the viewport changed). */
  function redraw() {
    if (leaving || arriving) render(performance.now());
    else parked?.();
  }

  const resolveCover = (completed: boolean) => {
    const done = settleCover;
    settleCover = null;
    done?.(completed);
  };
  const resolveUncover = (completed: boolean) => {
    const done = settleUncover;
    settleUncover = null;
    done?.(completed);
  };
  const active = () => !!(leaving || arriving || pending);

  const dropStandIn = () => {
    standInHost?.remove();
    standInHost = null;
  };

  /**
   * A browser Back swaps the route before the paint that uploads the copy of the page that left: the frame between used to
   * be the ground, one black frame. Instead, a second copy of that copy is shown as plain DOM, under the canvas, until the
   * shatter's first frame is drawn over it. False when there is no copy waiting.
   */
  const standIn = (): boolean => {
    const waiting = pending;
    if (waiting?.kind !== "leaving") return false;
    dropStandIn();
    const copy = waiting.wrapper.cloneNode(true) as HTMLElement;
    copy.removeAttribute("drawable");
    const from = [...waiting.wrapper.querySelectorAll("canvas")];
    copy.querySelectorAll("canvas").forEach((target, i) => {
      const source = from[i];
      if (!source?.width || !source.height) return;
      target.width = source.width;
      target.height = source.height;
      try {
        target.getContext("2d")?.drawImage(source, 0, 0);
      } catch {
        /* stays blank */
      }
    });
    const host = document.createElement("div");
    host.setAttribute("aria-hidden", "true");
    host.setAttribute("data-pk-keep", "");
    host.inert = true;
    Object.assign(host.style, { position: "fixed", inset: "0", zIndex: getComputedStyle(canvas).zIndex, pointerEvents: "none", overflow: "hidden" });
    host.append(copy);
    canvas.before(host); // the same layer, under the canvas
    standInHost = host;
    return true;
  };

  /** Nothing is playing: no paint handler, no request, no animation frame. The canvas keeps the last frame drawn. */
  const quiet = () => {
    canvas.onpaint = null;
    cancelAnimationFrame(beat);
    beat = 0;
  };

  /** Stops everything and settles both halves as cut. A new transition (or a reset) starts from here. */
  const abortAll = () => {
    coverId++;
    uncoverId++;
    captured = null;
    window.clearTimeout(captureTimer);
    dropStandIn();
    window.clearTimeout(leadTimer);
    leadTimer = 0;
    pending?.settle(false);
    leaving = null;
    arriving = null;
    quiet();
    resolveCover(false);
    resolveUncover(false);
  };

  const idle = () => {
    parked = null;
    window.clearTimeout(leadTimer);
    leadTimer = 0;
    quiet();
    canvas.dataset.state = "idle";
    delete canvas.dataset.mode;
    delete canvas.dataset.dir;
    if (!lost) kill?.clear();
  };

  /** A half could not be played: the page is already there, so the transition becomes a cut. */
  const cut = () => {
    abortAll();
    idle();
  };

  /** The shatter is over; with nothing arriving yet, the curtain rests closed (the ground, as a still frame). */
  const settleLeaving = () => {
    leaving = null;
    if (!arriving) {
      kill?.fill();
      parked = () => kill?.fill();
      canvas.dataset.state = "closed";
      if (!pending) quiet();
    }
    resolveCover(true);
  };

  const advance = (now: number) => {
    if (leaving && progressOf(leaving, now) >= 1) settleLeaving();
    if (arriving && progressOf(arriving, now) >= 1) {
      // The last frame is the page: clearing the canvas shows the real DOM with no jump.
      leaving = null;
      arriving = null;
      resolveCover(true);
      idle();
      resolveUncover(true);
    }
  };

  const tick = () => {
    drawn = performance.now();
    hold(drawn);
    render(drawn);
    advance(drawn);
  };

  const onPaint = (event: Event) => {
    if (lost || disposed || !kill) return cut();
    const waiting = pending;
    if (waiting) {
      const changed = (event as unknown as { changedElements?: Iterable<Element> }).changedElements;
      if (changed && [...changed].includes(waiting.wrapper)) waiting.upload(); // its own frame is drawn inside the upload
      else if (leaving || arriving) tick();
    } else tick();
    if (active()) canvas.requestPaint();
  };

  /**
   * The paint loop is the clock, so a loop that stops (a page the browser has throttled, a paint that never comes) would
   * hold the curtain. An animation frame watches it and draws the frame itself once a few have gone missing.
   */
  const watch = () => {
    beat = 0;
    if (!active()) return;
    if ((leaving || arriving) && performance.now() - drawn > STALL) tick();
    if (active()) beat = requestAnimationFrame(watch);
  };

  const engage = () => {
    canvas.onpaint = onPaint;
    if (!beat) beat = requestAnimationFrame(watch);
  };

  // ---------------------------------------------------------------- context, resize

  const onLost = (event: Event) => {
    event.preventDefault(); // lets the browser restore the context
    lost = true;
    epoch++;
    abortAll(); // every pending cover/uncover resolves: the page is never left behind a curtain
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
    redraw();
  };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  window.addEventListener("resize", onResize);

  /** The closed curtain, the ground as a still frame (the browser's Back with nothing captured). */
  const closeToGround = (o: CurtainOptions) => {
    abortAll();
    kill?.fill();
    parked = () => kill?.fill();
    canvas.dataset.state = "closed";
    canvas.dataset.mode = o.dither ? "dither" : "shatter";
    canvas.dataset.dir = String(o.dir);
  };

  /** Plays the captured page's shatter from now, as a link's cover does once its snapshot is in. */
  const shatterCaptured = (o: CurtainOptions) => {
    captured = null;
    window.clearTimeout(captureTimer);
    const now = performance.now();
    leaving = { o, slot: ensureSlots().out, start: now, duration: o.duration, bare: false };
    parked = null;
    canvas.dataset.state = "running";
    canvas.dataset.mode = o.dither ? "dither" : "shatter";
    canvas.dataset.dir = String(o.dir);
    drawn = now;
    render(now);
    dropStandIn(); // the shatter's first frame is over it
    engage();
    canvas.requestPaint();
  };

  const driver: CurtainDriver = {
    // The page is hidden from the first frame, and the new one is drawn over the shatter: the controller pushes the route
    // as soon as `onHidden` fires, and times the halves to overlap.
    overlaps: true,
    async cover(o) {
      const asked = epoch;
      await ready;
      if (epoch !== asked || !kill || lost || disposed) return false;
      abortAll(); // a new transition replaces the one in flight
      const id = coverId;
      const done = new Promise<boolean>((resolve) => (settleCover = resolve));
      const begin = () => {
        leadTimer = 0;
        if (id !== coverId || !kill) return; // cancelled while it waited for the paint
        const t0 = performance.now();
        void snapshot(ensureSlots().out, "leaving", () => {
          // Inside the uploading paint: the snapshot and its first frame land together.
          const now = performance.now();
          leaving = { o, slot: ensureSlots().out, start: now, duration: coverMs(o.duration, now - t0), bare: false };
          canvas.dataset.state = "running";
          canvas.dataset.mode = o.dither ? "dither" : "shatter";
          canvas.dataset.dir = String(o.dir);
          drawn = now;
          render(now);
          try {
            o.onHidden?.(); // the page is under an opaque frame: the route may swap now
          } catch {
            /* the controller's callback never stops a frame */
          }
        }).then((ok) => {
          if (id === coverId && !ok) cut();
        });
      };
      // The cube scene's response to a kill plays on the live page first: the snapshot (and so the shattering
      // cube) is taken `lead` ms in, with the flash gone, the ring running and the light falling.
      const lead = Math.max(0, o.lead ?? 0);
      if (lead > 0) leadTimer = window.setTimeout(begin, lead);
      else {
        // Copying the page takes tens of milliseconds: not inside the click's own task, or the click would wait for it to paint.
        // One frame later, after that paint, the page is as it was (it is live under the curtain until the first frame).
        requestAnimationFrame(() => (leadTimer = window.setTimeout(begin)));
      }
      return done;
    },
    async uncover(o) {
      const asked = epoch;
      await ready;
      // The dither stands in for a cut (reduced motion): it does not hold the page for its scenes, as a cut does not, or a
      // project page's era world (#28), which takes a few hundred ms to draw, would stretch the 400 ms dither past a second.
      if (!o.dither) await cubeReady();
      if (epoch !== asked || !kill || lost || disposed) return; // reset (or a lost context) while it waited: nothing to play
      if (arriving || settleUncover || pending?.kind === "arriving") {
        // An assemble that is still in flight is replaced (a cover in flight is not: the shatter is what it plays over).
        uncoverId++;
        if (pending?.kind === "arriving") pending.settle(false);
        arriving = null;
        resolveUncover(false);
      }
      const id = ++uncoverId;
      const done = new Promise<boolean>((resolve) => (settleUncover = resolve));
      void snapshot(ensureSlots().in, "arriving", () => {
        const now = performance.now();
        const span = assembleSpan(now, o);
        arriving = { o, slot: ensureSlots().in, start: span.start, duration: span.duration, bare: !leaving, title: titleRect() };
        canvas.dataset.state = "running";
        if (!leaving) {
          canvas.dataset.mode = o.dither ? "dither" : "shatter";
          canvas.dataset.dir = String(o.dir);
        }
        drawn = now;
        render(now);
      }).then((ok) => {
        if (id === uncoverId && !ok) cut();
      });
      await done;
    },
    capture() {
      if (!kill || lost || disposed || leaving || arriving || pending) return false;
      abortAll();
      const cap: NonNullable<typeof captured> = { o: null, uploaded: false };
      captured = cap;
      captureTimer = window.setTimeout(() => captured === cap && !cap.o && cut(), CAPTURE_WAIT);
      // Synchronous: the copy is of the page the visitor is leaving, whatever the router does after this task.
      void snapshot(ensureSlots().out, "leaving", () => {
        if (captured !== cap || !kill) return;
        cap.uploaded = true;
        if (cap.o) return shatterCaptured(cap.o);
        // Not claimed yet: hold the page as the shatter's first frame (the grid at rest is the page).
        const slot = ensureSlots().out;
        const rest = () => {
          if (!kill) return;
          const { width, height } = viewport();
          kill.draw({ mode: "kill", progress: 0, dir: -1, origin: [width / 2, height / 2], tone: palette.ink, texture: slot.texture, mip: mipLevel(kill.cell, dpr), opaque: true });
        };
        rest();
        parked = rest;
        canvas.dataset.state = "closed";
      }).then((ok) => {
        if (ok || captured !== cap) return;
        captured = null;
        window.clearTimeout(captureTimer);
        if (cap.o) closeToGround(cap.o); // claimed, but the copy failed: the closed curtain, as before
        else if (!active()) idle();
      });
      return true;
    },
    close(o) {
      if (!kill || lost || disposed) return;
      const cap = captured;
      if (!cap) return closeToGround(o);
      cap.o = o;
      window.clearTimeout(captureTimer);
      if (cap.uploaded) shatterCaptured(o);
      // The copy is still on its way to the paint that uploads it, where it draws the shatter's first frame: the page that
      // left holds until then, as DOM (standIn), so the new page is never seen before its scroll is put back, and nothing
      // goes black. The ground only if there is no copy to show.
      else if (!standIn()) kill.fill();
    },
    reset() {
      epoch++;
      abortAll();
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
      abortAll();
      abort.abort(lost ? "context-lost" : "disposed");
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      window.removeEventListener("resize", onResize);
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
