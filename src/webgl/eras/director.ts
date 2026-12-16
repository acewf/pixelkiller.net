/**
 * The era stage's director (spec #28, 5.1 to 5.8). It owns the canvas under Work: it reads the scroll and the
 * pointer, computes every era's build and every hand-over's `h`, blends the camera, chooses what to draw each frame,
 * loads era modules as their sections come near, runs the quality ladder, parks the loop when nothing moves, draws
 * still frames under reduced motion, answers a kill and a Back, and places the props.
 *
 * Each frame draws, at most:
 * 1. the full program of the object that is current (the leaving era's until `h = 0.5`, the arriving one's after: no
 *    cell of either is at rest between 0.28 and 0.72, so the switch cannot be seen), and its meshes if it has any
 *    (models, on the mesh pass: meshes.ts), in the depth it wrote;
 * 2. the seep-only program of any other era whose build is above zero, added over it;
 * 3. the cubes, only while a hand-over is in flight (and an era's own while they fly: the Gamesys win, the Leo Burnett
 *    morph, Undrd's chips). A hand-over pairs its two objects' real pieces over the pool (voxels.ts `pairUp`): every
 *    cube leaves from a piece of the object leaving and lands on a piece of the one arriving, splitting and merging
 *    where their counts differ, and the floor lets go of and lands each piece in the same frame as its cubes.
 *
 * Near a light era every program draws the ground its dawn and dusk ramps reach, bound to the corridors; once a frame
 * of it is drawn, the era's section and corridors drop their CSS ground (`data-drawn`), and take it back the moment
 * the stage stops drawing them.
 *
 * This module and its imports are the era stage's chunk, fetched only where the stage runs (never in the css tier).
 */
import { career, type ChapterId } from "@/content/career";
import { chromeState } from "@/components/chrome/chromeState";
import { frameScrollY } from "@/motion/frame";
import { backClock, KILL_EVENT, type KillDetail } from "@/motion/kill";
import { eraCrossfade, kill as killTokens } from "@/motion/tokens";
import { RAMP_INSET, type Rgb } from "@/theme/eras";
import { createLadder, LOAD_QUIET_MS } from "../core/ladder";
import { createGpuTimer } from "../core/gpuTimer";
import { linkProgram, uniformLocations } from "../core/program";
import type { createStage, Stage, StageFrame } from "../core/stage";
import type { QualityLevel, SceneRenderer } from "../core/types";
import { backAt, killAt } from "../scene/killFx";
import { MOBILE_DPR, MOBILE_SAMPLES } from "../scene/handoff";
import { clamp01, FLOOR_FALL, FLOOR_RISE, hAt, hSpan, landRise, ss, STAGGER, stages, wAt, type Extent } from "./build";
import { BASE_POSE, blendPoses, clipFeather, dockView, floorAt, lerpSlot, makeCamera, NARROW, NO_CLIP, POINTER_PITCH, POINTER_YAW, project, scissorTo, slotPixels, slotRect, slotView, viewFor, type Camera, type Pose, type SlotRect, type View } from "./camera";
import { FLOOR_UNIFORMS, FLOOR_VERTEX, floorFragment, type FloorUniform } from "./floor";
import { LIGHT_ERAS, NO_BAND } from "./ramps";
import { ERA_MODULES, eraColours, eraTint } from "./registry";
import type { GlbPart } from "../assets/glb";
import type { MeshPass, MeshSet } from "./meshes";
import type { EraColours, EraFrame, EraGlsl, EraModel, EraModule, EraPiece, EraProps, EraVoxels, Vox } from "./types";
import { datumVoxels, fillPair, pairUp, poolSeeds, poolSize, STRIDE } from "./voxels";

/** The chunk's marker: the css tier must never download it (e2e/tiers and e2e/eras check). */
const MARKER = "pk-era-stage:module";

/**
 * Opaque, no MSAA of the context's own (the stage multisamples its own buffer: `SAMPLES_AT`), a depth buffer for the cubes,
 * no stencil, and no context at all rather than a software one.
 */
export const ERA_ATTRIBUTES: WebGLContextAttributes = {
  alpha: false,
  antialias: false,
  depth: true,
  stencil: false,
  premultipliedAlpha: false,
  failIfMajorPerformanceCaveat: true,
};
/** Where the hic stage runs, the buffer is kept: its snapshot copies this canvas's last frame into the page's clone. */
export const ERA_ATTRIBUTES_KEPT: WebGLContextAttributes = { ...ERA_ATTRIBUTES, preserveDrawingBuffer: true };
/** The same set on every mount of the canvas (a context keeps the attributes of its first getContext). */
export const eraAttributes = (): WebGLContextAttributes =>
  document.documentElement.dataset.runTier === "hic" ? ERA_ATTRIBUTES_KEPT : ERA_ATTRIBUTES;

/**
 * Pixel-ratio cap by quality: the text is DOM, so the floor can be softer than the page (spec 8). At Q2, until an era
 * builds (the hero, the fold, the bare floor before the first hand-over, and the close), the stage draws at the cube's
 * canvas's ratio (fold `ratio`), so the cube changes canvas at one resolution; the first hand-over's cloud covers the drop.
 */
const DPR_AT: Record<QualityLevel, number> = { 2: 1.25, 1: 1, 0: 1 };
/** Multisampling by quality (the stage's own buffer, resolved into the canvas): edges as clean as the cube's canvas's. */
const SAMPLES_AT: Record<QualityLevel, number> = { 2: 4, 1: 0, 0: 0 };
/**
 * Below 900 px the scene is a slot of the page, not a backdrop: it is drawn at the phone's own resolution (up to 2.5),
 * multisampled at Q2 and Q1, with the models' full detail until Q0 (scene/handoff `MOBILE_DPR`, `MOBILE_SAMPLES`).
 */
/** Below 900 px, from a media query the browser keeps current: `innerWidth`, read on every frame, forced a style recalc. */
let narrowQuery: MediaQueryList | null = null;
const phone = () => (narrowQuery ??= window.matchMedia(`(width < ${NARROW}px)`)).matches;
const dprAt = (q: QualityLevel) => (phone() ? MOBILE_DPR : DPR_AT)[q];
const samplesAt = (q: QualityLevel) => (phone() ? MOBILE_SAMPLES : SAMPLES_AT)[q];
/** The models' level of detail at a quality: the low one below Q2, or on a phone at Q0 only. */
const lodAt = (q: QualityLevel): Lod => (q < (phone() ? 1 : 2) ? "lo" : "hi");
/** Dust layers by quality. */
const DUST_AT: Record<QualityLevel, number> = { 2: 2, 1: 1, 0: 0 };
/** Builds and hand-overs ease toward the scroll with this time constant (s), so a jump reads as a quick scrub. */
const FOLLOW = 0.07;
/** The pointer's easing (s). */
const POINTER_FOLLOW = 0.12;
/** An era module is fetched once its section is this many viewports from the screen. */
const NEAR = 1.5;
/** Below 900 px, the stage's margin leans ahead of the scroll until it has been still this long (ms), then centres. */
const GLUE_SETTLE = 250;
/** Builds are reported to the chrome to this step. */
const BUILD_STEP = 100;
/**
 * The elements of an era's header that take its build as `--w` (eras.css, at `@property --w`): scrubbed from 900 px up;
 * below it they take the header's state (`data-built` on `.pk-era__head`), which eras.css lists the same way.
 */
export const W_MARKS = ".pk-era__title, .pk-era__chip, .pk-adstrip, .pk-toy";
/** The build from which an era's rows show their accents (`data-built`): half way, where its object starts to land. */
const BUILT_AT = 0.5;
/** A docked light era's band: the whole canvas lies past its dawn and before its dusk, on its own ground. */
const FULL_BAND = [-2, -1, 1e6, 1e6 + 1] as const;

/** The quality this session has settled at: the ladder only steps down. */
let sessionQuality: QualityLevel = 2;
/**
 * Whether eras may be built yet. At load the first era is within `NEAR` of the hero, so its programs would link and its
 * model upload while the hero's cube starts (the stage mounts first), competing with it for the GPU and the main thread.
 * The build waits for the cube's first frame and an idle moment (`ERA_DEFER` if the cube never draws), or for the
 * visitor's first move (a scroll, a wheel, a touch, a key), whichever comes first. Its module and its model's bytes are
 * fetched on approach as before (at low priority), so a visitor who scrolls straight to it waits a few frames, not the
 * network: the era is whole before its hand-over shows it. A page opened down the page (a fragment, a restored scroll) or
 * docked builds at once. Open for the document.
 */
let erasOpen = false;
/** How long the eras' builds wait for the cube's first frame (ms), then for an idle moment. */
const ERA_DEFER = 3000;
const INTENT = ["scroll", "wheel", "touchstart", "keydown"] as const;

/** What the director needs from the page. */
export interface EraEnv {
  work: HTMLElement;
  /** The era sections, in chapter order. */
  sections: readonly HTMLElement[];
  /** The props layer. */
  props: HTMLElement;
  /** The canvas holds a frame for where the page is (or there is nothing of Work to draw). */
  onDrawn(): void;
  /**
   * The stage loop, passed in from mountScene's chunk, which the page has already loaded for the cube and for this
   * canvas: imported here as well, the bundler would ship a second copy in this chunk.
   */
  createStage: typeof createStage;
  /**
   * Docked (a project page): the stage draws this era alone, at its peak build (1, never read from the scroll), in a
   * canvas that is a box on the page rather than the screen. `work` is that box (the stage draws while it is on screen),
   * `sections` is empty, and there is no text column to keep clear, no hand-over and no light era's ramp to follow.
   */
  fixed?: ChapterId;
}

interface Program {
  p: WebGLProgram;
  at: Record<string, WebGLUniformLocation | null>;
}

interface Slot {
  id: ChapterId;
  el: HTMLElement;
  /** Its slot in the page (`[data-slot]`), where its object stands below 900 px. */
  box: HTMLElement | null;
  ext: Extent;
  /** The build, eased. */
  w: number;
  colours: EraColours;
  tint: Rgb;
  requested: boolean;
  module: EraModule | null;
  full: Program | null;
  seep: Program | null;
  props: EraProps | null;
  /** Its model, for an era that has one. */
  model: ModelState | null;
  /** The era's header (`.pk-era__head`), and its document extent. */
  head: HTMLElement | null;
  headExt: Extent;
  /** The header's elements that take the build as `--w` (eras.css): the title, the chip, the ad strip, the toy. */
  marks: HTMLElement[];
  /** The last `--w` written on them. */
  written: string;
  /** The rows' state as last written (`data-built`), null before the first frame. */
  built: boolean | null;
  /** The header's state as last written (`data-built` on `.pk-era__head`, below 900 px), null before it is. */
  headBuilt: boolean | null;
}

type Lod = "hi" | "lo";
/** An era's model: its parts and meshes by level of detail, as they load, and its pieces by cut (from 900 px up, below). */
interface ModelState {
  parts: Partial<Record<Lod, GlbPart[]>>;
  sets: Partial<Record<Lod, MeshSet>>;
  loading: Set<Lod>;
  cut: Map<boolean, EraPiece[][]>;
}

/** What a floor pass is told about the object it draws. */
interface Picture {
  slot: Slot | null;
  w: number;
  vin: number;
  vout: number;
  fade: number;
}

/** Links one floor program: `full`, or the era's seep alone. Null on failure. */
async function floorProgram(gl: WebGL2RenderingContext, glsl: EraGlsl | null, full: boolean, extra: readonly string[], label: string, signal: AbortSignal): Promise<Program | null> {
  const p = await linkProgram(gl, FLOOR_VERTEX, floorFragment(glsl, full), `${label} ${full ? "floor" : "seep"}`, signal);
  if (!p || gl.isContextLost()) return null;
  return { p, at: uniformLocations(gl, p, [...FLOOR_UNIFORMS, ...extra]) };
}

const lerp3 = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** A light era's stretch of the document: its section and the corridors that ramp to it and away. */
interface Light {
  index: number;
  els: HTMLElement[];
  /** The dawn's start and end and the dusk's start and end (document px), inset as the corridors' gradients are. */
  band: [number, number, number, number];
  top: number;
  bot: number;
}

/** The era stage as a renderer that mountScene can mount, remount on a theme change and restore after a context loss. */
export function createEraRenderer(env: EraEnv): SceneRenderer {
  const abort = new AbortController();
  let stage: Stage | null = null;
  let teardown: (() => void) | null = null;
  let disposed = false;

  return {
    async mount(canvas, options) {
      performance.mark(MARKER);
      const pinned = options.quality !== undefined;
      let quality: QualityLevel = options.quality ?? sessionQuality;
      // Drawn while Work or the hero is on screen, not while the canvas is: below 900 px the canvas is part of the page and
      // follows the screen only as frames are drawn (`glue`), so after a jump it stands where the last frame left it.
      const top = env.fixed ? null : document.getElementById("top");
      const created = env.createStage(canvas, {
        attributes: eraAttributes(),
        maxDpr: dprAt(quality),
        watch: env.fixed ? undefined : [env.work, ...(top ? [top] : [])],
      });
      if (!created) return false;
      stage = created;
      const gl = created.gl;
      const signal = abort.signal;
      const [[genericFull, fold], genericSeep, voxels] = await Promise.all([
        // The hero's fold, with the plan the generic program draws (fold.ts `PLAN`), and the cube program are their own
        // chunks, fetched while the seep links.
        import("./fold").then(({ createFold, PLAN }) => Promise.all([floorProgram(gl, PLAN, true, ["uPlan"], "era generic", signal), createFold(gl, signal)])),
        floorProgram(gl, null, false, [], "era generic", signal),
        import("./voxelPass").then(({ createVoxelPass }) => createVoxelPass(gl, signal)),
      ]);
      if (disposed || !genericFull || !genericSeep || !voxels || !fold) {
        for (const p of [genericFull, genericSeep]) if (p && !gl.isContextLost()) gl.deleteProgram(p.p);
        voxels?.dispose();
        fold?.dispose();
        return false;
      }

      const root = document.documentElement;
      const emptyVao = gl.createVertexArray();
      const timer = createGpuTimer(gl);
      const ladder = createLadder();
      const pool = poolSize(false);
      const seeds = poolSeeds(pool);
      const pairData = new Float32Array(pool * STRIDE);
      let loadedPair = "";
      /** The hand-over loaded: its two objects and their pairing (the test hook reads its matter). */
      let loaded: { a: Vox[]; b: Vox[]; pairs: [number, number][] } | null = null;

      const slots: Slot[] = career.chapters.map((ch, i) => ({
        id: ch.id,
        el: env.sections[i] ?? env.work,
        box: env.sections[i]?.querySelector<HTMLElement>(":scope > [data-slot]") ?? null,
        ext: { top: 0, bot: 0 },
        w: 0,
        colours: eraColours(ch.id),
        tint: eraTint(ch.id),
        requested: false,
        module: null,
        full: null,
        seep: null,
        props: null,
        model: null,
        head: env.sections[i]?.querySelector<HTMLElement>(".pk-era__head") ?? null,
        headExt: { top: 0, bot: 0 },
        marks: [...(env.sections[i]?.querySelectorAll<HTMLElement>(W_MARKS) ?? [])],
        written: "",
        built: null,
        headBuilt: null,
      }));
      const datumColours = eraColours(null);
      /** The docked era, and its place among the light eras (-1 for a dark one). */
      const fixed = env.fixed ? (slots.find((s) => s.id === env.fixed) ?? null) : null;
      const fixedLight = fixed ? LIGHT_ERAS.indexOf(fixed.id) : -1;
      /** How much of the scene is kept quiet beside the text column: none on a phone, or where the stage is docked. */
      const safeZ = (view: View) => (fixed || view.width < NARROW ? 0 : 0.72);
      /** Object o: 0 and 10 the bare floor, 1..9 the eras. */
      const slotOf = (o: number): Slot | null => (o >= 1 && o <= slots.length ? slots[o - 1] : null);
      const pairs = slots.length + 1;
      const hs = new Array<number>(pairs).fill(0);

      // ---------------------------------------------------------------- measuring the page
      let vh = window.innerHeight;
      let safeX = 0;
      let runs: [number, number][] = [];
      const lights: Light[] = (fixed ? [] : LIGHT_ERAS).map((id, index) => {
        const corridor = (dir: string) => env.work.querySelector<HTMLElement>(`.pk-corridor[data-ramp="${dir}"][data-ramp-era="${id}"]`);
        const els = [env.sections[slots.findIndex((s) => s.id === id)], corridor("dawn"), corridor("dusk")].filter((el): el is HTMLElement => !!el);
        return { index, els, band: [0, 0, 0, 0], top: 0, bot: 0 };
      });
      /** Below 900 px, an era that lands in its slot (`landsInSlot`) has its rise bent to land as the slot is wholly on screen. */
      const bend = (s: Slot) => {
        const box = s.module?.landsInSlot && !fixed && phone() ? s.box?.getBoundingClientRect() : undefined;
        s.ext.rise = box?.height ? landRise(s.ext, box.bottom + window.scrollY - s.ext.top - vh / 2, vh) : undefined;
      };
      const measure = () => {
        const sy = window.scrollY;
        vh = window.innerHeight;
        if (fixed) return;
        for (const l of lights) {
          const [section, dawn, dusk] = l.els.map((el) => el.getBoundingClientRect());
          const inset = (r: DOMRect | undefined, at: number) => (r ? r.top + sy + r.height * (at ? 1 - RAMP_INSET : RAMP_INSET) : NaN);
          l.band = [inset(dawn, 0), inset(dawn, 1), inset(dusk, 0), inset(dusk, 1)];
          l.top = (dawn ?? section).top + sy;
          l.bot = (dusk ?? section).bottom + sy;
        }
        for (const s of slots) {
          const r = s.el.getBoundingClientRect();
          s.ext.top = r.top + sy;
          s.ext.bot = r.bottom + sy;
          const h = s.head?.getBoundingClientRect() ?? r;
          s.headExt.top = h.top + sy;
          s.headExt.bot = h.bottom + sy;
          bend(s);
        }
        const column = env.sections[0]?.querySelector(".pk-era__col")?.getBoundingClientRect();
        safeX = column ? column.right + 30 : 0;
        // The runs of text a hand-over's cubes quiet under on phones as they cross between slots: Work's head, each era's
        // text below its slot, and Roles. At rest the scene stands in its slot, clear of every line of text.
        const texts = [env.work.querySelector(":scope > .shell"), ...env.sections.map((s) => s.querySelector(":scope > .shell")), document.getElementById("roles")];
        runs = texts.flatMap((el) => {
          const r = el?.getBoundingClientRect();
          return r ? [[r.top + sy, r.bottom + sy] as [number, number]] : [];
        });
        fold.measure(sy, slots[slots.length - 1].ext);
      };
      measure();

      // ---------------------------------------------------------------- inputs
      const pointer = { x: -1, y: -1, px: 0, py: 0, tpx: 0, tpy: 0, on: 0, ton: 0 };
      let workVisible = (() => {
        const r = env.work.getBoundingClientRect();
        return r.bottom > 0 && r.top < window.innerHeight;
      })();
      let snap = true;
      /** How much of its era colour the bare floor's plan keeps (fold.ts `PLAN`), from the eased builds. */
      let plan = 1;
      let paused = false;
      let kill: { start: number; total: number; lead: number } | null = null;
      let relight: { start: number; total: number } | null = null;
      const back = backClock();
      if (back && performance.now() - back.at < back.total) relight = { start: back.at, total: back.total };

      const wake = () => {
        if (workVisible && !paused) created.invalidate();
      };
      // An attribute (EraStage's `data-shown:visible`), not an inline style: the dock's plate tests it inside a :has(), and a
      // :has() that tests `style` is re-checked on every inline style write on the page (has-guard.test).
      const show = () => {
        const on = workVisible && drawnOnce;
        canvas.toggleAttribute("data-shown", on);
        env.props.toggleAttribute("data-shown", on);
      };
      // A light era's section and corridors keep their CSS ground until a frame of it is drawn, and take it back as
      // soon as the stage stops drawing it (Work off screen, another light era nearer, the stage gone).
      let drawnLight = -1;
      const markLight = (index: number) => {
        if (index === drawnLight) return;
        for (const l of lights) for (const el of l.els) el.toggleAttribute("data-drawn", l.index === index);
        drawnLight = index;
      };
      const onScroll = () => wake();
      const onMove = (event: PointerEvent) => {
        if (event.pointerType === "touch") return;
        // Docked, the pointer is read in the canvas's own box.
        const box = fixed ? canvas.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
        pointer.x = event.clientX - box.left;
        pointer.y = event.clientY - box.top;
        pointer.tpx = Math.max(-1, Math.min(1, (pointer.x / box.width) * 2 - 1));
        pointer.tpy = Math.max(-1, Math.min(1, (pointer.y / box.height) * 2 - 1));
        pointer.ton = Math.abs(pointer.tpx) < 1 && Math.abs(pointer.tpy) < 1 ? 1 : 0;
        wake();
      };
      const onLeave = () => {
        pointer.ton = 0;
        pointer.x = -1;
        wake();
      };
      const onResize = () => {
        measure();
        snap = true;
        wake();
      };
      let killTimer: number | undefined;
      const onKill = (event: Event) => {
        const { mode, total, lead } = (event as CustomEvent<KillDetail>).detail;
        if (mode !== "curtain") return;
        kill = { start: performance.now(), total, lead };
        relight = null;
        wake();
        // Still here once the kill is over (the navigation did not happen): the light comes back as it does on Back.
        window.clearTimeout(killTimer);
        killTimer = window.setTimeout(() => {
          relight = { start: performance.now(), total };
          kill = null;
          paused = false;
          wake();
        }, total);
      };
      const onToy = (event: Event) => {
        const { era, action } = (event as CustomEvent<{ era: ChapterId; action: string }>).detail;
        slots.find((s) => s.id === era)?.module?.toy?.(action);
        wake();
      };
      // Work, or the hero, where the floor comes up under the cube and the stage takes the cube over (fold.ts).
      const seen = new Set<Element>();
      const visibility = new IntersectionObserver((entries) => {
        const was = workVisible;
        for (const e of entries) seen[e.isIntersecting ? "add" : "delete"](e.target);
        workVisible = seen.size > 0;
        if (workVisible && !was) snap = true;
        if (!workVisible) markLight(-1);
        show();
        if (!workVisible) env.onDrawn();
        wake();
      });
      visibility.observe(env.work);
      const hero = document.getElementById("top");
      if (hero) visibility.observe(hero);
      // The page's layout moved (fonts, a toy's result, a title re-set by its build): measure again, keep easing.
      const resized = new ResizeObserver(() => {
        measure();
        wake();
      });
      resized.observe(document.querySelector("main") ?? document.body);
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("pointermove", onMove, { passive: true });
      root.addEventListener("pointerleave", onLeave);
      window.addEventListener("resize", onResize);
      window.addEventListener(KILL_EVENT, onKill);
      window.addEventListener("pk:era-toy", onToy);
      void document.fonts?.ready.then(onResize);
      if (!workVisible) env.onDrawn();

      // ---------------------------------------------------------------- era modules
      // An era is fetched as it comes near (its module, and its model's bytes), and built (its programs linked, its model
      // uploaded) once the gate is open (`erasOpen`): the cube up and the page idle, or the visitor's first move.
      if (fixed || window.scrollY > 0) erasOpen = true;
      let letIn = () => {};
      const gate = erasOpen ? Promise.resolve() : new Promise<void>((resolve) => (letIn = resolve));
      let deferTimer = 0;
      let deferIdle = 0;
      // The hero's cube: once it has drawn its first frame, what a build would compete with is done.
      const cube = document.querySelector<HTMLElement>("canvas.pk-stage");
      const cubeDrawn = new MutationObserver(() => cube?.dataset.drawn !== undefined && settle());
      const closeGate = () => {
        for (const type of INTENT) window.removeEventListener(type, openGate, { capture: true });
        cubeDrawn.disconnect();
        window.clearTimeout(deferTimer);
        if (deferIdle && window.cancelIdleCallback) window.cancelIdleCallback(deferIdle);
      };
      function openGate() {
        closeGate();
        erasOpen = true;
        letIn();
      }
      /** The page has settled: the gate opens at the next idle moment. */
      function settle() {
        if (deferIdle || erasOpen) return;
        cubeDrawn.disconnect();
        window.clearTimeout(deferTimer);
        if (window.requestIdleCallback) deferIdle = window.requestIdleCallback(openGate, { timeout: 1500 });
        else openGate();
      }
      if (!erasOpen) {
        for (const type of INTENT) window.addEventListener(type, openGate, { capture: true, passive: true });
        if (cube?.dataset.drawn !== undefined) settle();
        else {
          if (cube) cubeDrawn.observe(cube, { attributes: true, attributeFilter: ["data-drawn"] });
          deferTimer = window.setTimeout(settle, ERA_DEFER);
        }
      }
      const request = (slot: Slot) => {
        slot.requested = true;
        const load = ERA_MODULES[slot.id];
        if (!load) return;
        void models(); // the model reader, fetched beside the module
        load()
          .then(async (factory) => {
            if (disposed) return;
            const mod = factory();
            if (mod.model) prefetchModel(mod.model, lodAt(quality));
            await gate;
            if (disposed) return;
            if (mod.model) void meshPass(); // links beside the era's own programs, so the model is in with them
            const [full, seep] = await Promise.all([
              floorProgram(gl, mod.glsl, true, mod.uniforms, `era ${mod.id}`, signal),
              floorProgram(gl, mod.glsl, false, mod.uniforms, `era ${mod.id}`, signal),
            ]);
            if (disposed || !full || !seep) {
              for (const p of [full, seep]) if (p && !gl.isContextLost()) gl.deleteProgram(p.p);
              return;
            }
            slot.module = mod;
            slot.full = full;
            slot.seep = seep;
            quietUntil = performance.now() + LOAD_QUIET_MS;
            slot.ext.lead = mod.lead;
            slot.ext.tail = mod.tail;
            bend(slot);
            slot.props = mod.props?.(env.props) ?? null;
            // Its model, fetched now (on approach, with the module) at the level of detail the ladder is at.
            if (mod.model) {
              slot.model = { parts: {}, sets: {}, loading: new Set(), cut: new Map() };
              loadModel(slot, lodAt(quality));
            }
            snap = true;
            wake();
          })
          .catch((error: unknown) => console.error(`[webgl] era ${slot.id}`, error));
      };

      // The mesh pass, the model reader and the voxeliser: one chunk, fetched once an era with a model loads.
      type Models = typeof import("./meshes");
      let chunk: Promise<Models> | null = null;
      let lib: Models | null = null;
      const models = () => (chunk ??= import("./meshes").then((m) => (lib = m)));
      let meshing: Promise<MeshPass | null> | null = null;
      let meshes: MeshPass | null = null;
      const meshPass = () => (meshing ??= models().then((m) => m.createMeshPass(gl, signal)).then((p) => (meshes = p)));
      const modelUrl = (spec: EraModel, lod: Lod) => `/models/eras/${spec.name}${lod === "lo" ? ".lo" : ""}.glb`;
      /**
       * An era's model's bytes and baked cuts, fetched with its module (meshes.ts keeps them), not after its programs and
       * the mesh pass have linked; reading them waits for `loadModel`, after the gate. Low priority on approach, the
       * default for a docked stage, which needs its model now.
       */
      const prefetchModel = (spec: EraModel, lod: Lod) =>
        void models()
          .then((m) => {
            const priority = fixed ? undefined : "low";
            m.prefetchGlb(modelUrl(spec, lod), priority);
            m.prefetchCuts(spec, priority);
          })
          .catch(() => {}); // loadModel fetches what is missing, and reports what fails
      const soon = (run: () => void) => (window.requestIdleCallback ? window.requestIdleCallback(run, { timeout: 600 }) : window.setTimeout(run));
      // Where an era's baked pieces cannot be fetched, its model is cut here, off the frame (`loadModel`).
      // A docked stage (a project page) is mounted mid-kill, and cutting its model is one long task (about 400 ms): forced in
      // by the idle timeout, it froze the shatter and held the arriving page's copy past it (the curtain parked closed).
      // Docked, the stage shows without its model's cut (`fixed.full`), so the cut waits for the transition to end and then
      // the settle cap, clear of the frames in which input comes back.
      const idle = (run: () => void) => {
        const root = document.documentElement;
        if (!fixed || !root.dataset.transition) return soon(run);
        const after = new MutationObserver(() => {
          if (root.dataset.transition && !disposed) return;
          after.disconnect();
          if (!disposed) window.setTimeout(() => !disposed && soon(run), killTokens.settleCap);
        });
        after.observe(root, { attributes: true, attributeFilter: ["data-transition"] });
      };
      /**
       * An era's model's pieces for a cut: the baked ones (seeded by `loadModel`), or, where they could not be fetched,
       * cut now if the model is in (src/webgl/assets voxelize).
       */
      const modelCut = (slot: Slot, narrow: boolean): EraPiece[][] | undefined => {
        const ms = slot.model;
        const spec = slot.module?.model;
        const parts = ms?.parts.hi ?? ms?.parts.lo;
        if (!ms || !spec || !parts || !lib) return undefined;
        let cut = ms.cut.get(narrow);
        if (!cut) {
          cut = lib.cutModel(parts, spec, narrow);
          ms.cut.set(narrow, cut);
        }
        return cut;
      };
      /**
       * Fetches an era's model at a level of detail and uploads its drawn parts, with its pieces for both cuts, baked from
       * the full-detail model (meshes.ts `loadCuts`; at either level a piece stands where the mesh has matter:
       * cuts.test.ts). Only when the baked pieces cannot be fetched is the model cut here, off the frame.
       */
      const loadModel = (slot: Slot, lod: Lod) => {
        const ms = slot.model;
        const spec = slot.module?.model;
        if (!ms || !spec || ms.loading.has(lod)) return;
        ms.loading.add(lod);
        void Promise.all([models(), meshPass()])
          .then(async ([m, pass]) => {
            const [parts, baked] = await Promise.all([
              m.loadGlb(modelUrl(spec, lod)),
              m.loadCuts(spec).catch((error: unknown) => {
                console.warn(`[webgl] era ${slot.id} cuts: cutting the model here`, error);
                return null;
              }),
            ]);
            if (disposed || !pass || gl.isContextLost()) return;
            ms.parts[lod] = parts;
            const drawn = spec.draw.map((n) => parts.find((q) => q.name === n)).filter((q): q is GlbPart => !!q);
            ms.sets[lod] = pass.load([m.toEraMesh(drawn).mesh], drawn.map((q) => spec.gates?.[q.name]), drawn.map((q) => spec.glow?.[q.name]));
            quietUntil = performance.now() + LOAD_QUIET_MS;
            if (baked) {
              for (const narrow of [false, true]) if (!ms.cut.has(narrow)) ms.cut.set(narrow, baked[narrow ? 1 : 0]);
              wake();
              return;
            }
            idle(() => {
              if (disposed) return;
              modelCut(slot, lastNarrow ?? false);
              quietUntil = performance.now() + LOAD_QUIET_MS;
              wake();
            });
          })
          .catch((error: unknown) => console.error(`[webgl] era ${slot.id} model`, error));
      };
      /** Whether an era's model is drawn (and flown): loaded, and its pieces cut for this cut. */
      const modelReady = (s: Slot | null, narrow: boolean) => !!s?.model && !!(s.model.sets.hi ?? s.model.sets.lo) && s.model.cut.has(narrow);
      /** An era still drawn as the generic plan or without its model: the stage's first frame waits for it (Back). */
      const unready = (s: Slot | null, narrow: boolean) => !!s && !(s.full && (!s.module?.model || modelReady(s, narrow)));
      let waiting = false;
      const born = performance.now();
      // The settle cap shows a stage still waiting on its era (below); one that is drawn whole has nothing to redraw.
      const settled = window.setTimeout(() => (waiting || !drawnOnce) && wake(), killTokens.settleCap);
      /** Draws an era's meshes in the floor's depth, with the presence the floor pass had. */
      const drawMeshes = (pic: Picture, cam: Camera, view: View, f: StageFrame, shared: Shared) => {
        const s = pic.slot;
        const mod = s?.module;
        const narrow = !fixed && view.width < NARROW;
        if (!s?.model || !meshes || !mod || !modelReady(s, narrow)) return;
        const want: Lod = lodAt(quality);
        const set = s.model.sets[want] ?? s.model.sets[want === "hi" ? "lo" : "hi"];
        if (!s.model.sets[want]) loadModel(s, want);
        if (!set) return;
        const at = meshes.at;
        gl.useProgram(meshes.program);
        gl.depthFunc(gl.LESS);
        gl.uniform3fv(at.uCam, cam.pos);
        gl.uniform3fv(at.uR, cam.r);
        gl.uniform3fv(at.uU, cam.u);
        gl.uniform3fv(at.uF, cam.f);
        gl.uniform2f(at.uShift, view.shift[0], view.shift[1]);
        gl.uniform2f(at.uRes, f.width, f.height);
        gl.uniform3f(at.uSafe, safeX * f.dpr, 70 * f.dpr, safeZ(view));
        gl.uniform4f(at.uText, ...shared.text);
        gl.uniform1f(at.uPx, f.dpr);
        gl.uniform4f(at.uBand, ...shared.band);
        gl.uniform1f(at.uRamp, shared.ramp);
        gl.uniform3f(at.uTint, ...s.tint);
        gl.uniform1f(at.uVin, pic.vin);
        gl.uniform1f(at.uVout, pic.vout);
        gl.uniform1f(at.uLight, shared.light);
        // The models are closed and wound outward: their back faces need no shading (a gated mesh tests depth late).
        gl.enable(gl.CULL_FACE);
        scissor(true);
        set.draw(0, mod.meshPose?.() ?? null, mod.meshGate?.() ?? null, mod.meshPulse?.());
        scissor(false);
        gl.disable(gl.CULL_FACE);
        gl.depthFunc(gl.ALWAYS);
      };

      // ---------------------------------------------------------------- objects as voxels
      const voxelCache = new Map<string, EraVoxels>();
      /** The id of object o as the voxel pass sees it: a module's object only once its programs draw it, with its model once that is drawn. */
      const objectId = (o: number, narrow: boolean) => {
        const s = slotOf(o);
        return s ? `${s.id}${s.full ? (s.module?.variant ?? "") : ":fallback"}${modelReady(s, narrow) ? ":model" : ""}` : "datum";
      };
      const objectVoxels = (o: number, narrow: boolean): EraVoxels => {
        const key = `${objectId(o, narrow)}:${narrow}`;
        let v = voxelCache.get(key);
        if (!v) {
          const s = slotOf(o);
          v = s?.full && s.module ? s.module.voxels(narrow, modelReady(s, narrow) ? modelCut(s, narrow) : undefined) : { inn: datumVoxels(narrow, (s?.colours ?? datumColours).flight, o + 1) };
          voxelCache.set(key, v);
        }
        return v;
      };
      const leaving = (o: number, narrow: boolean): Vox[] => {
        const v = objectVoxels(o, narrow);
        return v.out ?? v.inn;
      };

      // ---------------------------------------------------------------- slots (below 900 px)
      const heroBox = document.querySelector<HTMLElement>("#top [data-slot='hero']");
      const closeBox = env.work.querySelector<HTMLElement>("[data-slot='close']");
      /** Object o's slot on screen: 0 the hero's (the plan the cube is laid into), 1..9 the eras', 10 the close's. */
      const slotBox = (o: number): SlotRect | null => {
        const el = o < 1 ? heroBox : o > slots.length ? closeBox : slots[o - 1].box;
        const r = el?.getBoundingClientRect();
        if (!r || r.width <= 0 || r.height <= 0) return null;
        // In the canvas's own coordinates, clamped to its edges, not the screen's: below 900 px it reaches past the screen,
        // and a slot in that margin is drawn where it is (a fast swipe shows the margin before the next frame).
        const kind = o < 1 || o > slots.length ? "cube" : "era";
        return lift ? slotRect({ left: r.left, top: r.top + lift, width: r.width, height: r.height }, kind, canvasH) : slotRect(r, kind, vh);
      };
      /** Whether object o's slot (as `slotBox` numbers them) has any of itself on screen. */
      const slotShown = (o: number): boolean => {
        const el = o < 1 ? heroBox : o > slots.length ? closeBox : slots[o - 1].box;
        const r = el?.getBoundingClientRect();
        return !!r && r.height > 0 && r.bottom > 0 && r.top < vh;
      };
      /**
       * Where hand-over `pair`'s cloud flies from, below 900 px: the slot it leaves, while that slot is on screen as the
       * hand-over starts (centre `c` at its span's start); else from just under the screen, where the arriving section's
       * ground comes in. On a phone an era's text and projects stand between two slots, so the slot left is a screen or
       * more above by then: flown from there, the cloud came down from the top against the scroll; now it rises into its
       * slot with the page. Decided from the layout, not the frame, so a scroll never flips it mid-flight; but a slot on
       * screen now is always where the cloud comes from, so after a jump back onto it (Back, a link) its object lands
       * there as the hand-over eases home, not under the screen while its slot stands empty.
       */
      const origin = (pair: number, from: SlotRect, to: SlotRect, c: number): SlotRect => {
        const r = (pair < 1 ? heroBox : slots[pair - 1].box)?.getBoundingClientRect();
        if (!r || (r.bottom > 0 && r.top < vh)) return from;
        const [start] = hSpan(pair > 0 ? slots[pair - 1].ext : null, pair < slots.length ? slots[pair].ext : null, vh);
        return r.bottom + (c - start) < 0 ? { ...to, top: lift + vh + 8 } : from;
      };
      /** Below 900 px (not docked) the canvas and the props layer are part of the page (render: `lift`). */
      const glued = () => !fixed && phone();
      /** How far the canvas's top stands above the screen's this frame (CSS px), and its offset in Work (`--pk-glue-y`). */
      let lift = 0;
      let glueY = 0;
      /** The scroll at the last frame drawn, and which way it last moved (1 down, -1 up, 0 not yet). */
      let glueSy = 0;
      let glueDir = 0;
      /** When the scroll last moved (ms), and the canvas's CSS height (render). */
      let glueAt = 0;
      let canvasH = 0;
      let gluedAt = Number.NaN;
      /** Moves the canvas and the props layer to the frame just drawn into them, and never without one. */
      const glue = () => {
        if (glueY === gluedAt) return;
        gluedAt = glueY;
        canvas.style.setProperty("--pk-glue-y", String(glueY));
        env.props.style.setProperty("--pk-glue-y", String(glueY));
      };
      /** The slot this frame draws in (null: the whole canvas), its box in device px, and how far in its edge fades. */
      let anchor: SlotRect | null = null;
      /** Below 900 px, a hand-over's cubes' own anchor while they rise from under the screen (`rise`); null otherwise. */
      let cloud: SlotRect | null = null;
      let clipBox: readonly [number, number, number, number] = NO_CLIP;
      let feather = 1;
      const anchorTo = (slot: SlotRect | null, view: View, f: StageFrame): View => {
        anchor = slot;
        clipBox = slot ? slotPixels(slot, f.dpr, f.height) : NO_CLIP;
        feather = slot ? clipFeather(slot, f.dpr) : 1;
        return slot ? slotView(view.width, view.height, slot) : view;
      };
      /** Keeps what is drawn next inside the slot (the fold, the models, an era's own cubes); the hand-over's cubes cross. */
      const scissor = (on: boolean) => {
        if (on && anchor) {
          gl.enable(gl.SCISSOR_TEST);
          scissorTo(gl, clipBox);
        } else gl.disable(gl.SCISSOR_TEST);
      };
      /** The test hook's view of the object drawn: its camera, its screen and which object. */
      let shot: { cam: Camera; view: View; o: number } | null = null;

      // ---------------------------------------------------------------- drawing
      let lastTime = 0;
      let lastReal = performance.now();
      /** The scroll position the last frame was drawn at. */
      let lastY = 0;
      let lastNarrow: boolean | null = null;
      let frames = 0;
      /** The ratio the hero's cube is drawn at, while it is (0: the quality's own). */
      let heroRatio = 0;
      let cubes = 0;
      let burstCubes = 0;
      let chipCubes = 0;
      /** The light era whose ramps the last frame drew, -1 for none. */
      let lit = -1;
      let drawnOnce = false;
      const RM = { from: -1, to: -1, f: 1 };
      const builds = () => slots.map((s) => s.w);

      const setFloor = (prog: Program, pic: Picture, cam: Camera, view: View, f: StageFrame, shared: Shared) => {
        const at = prog.at as Record<FloorUniform, WebGLUniformLocation | null>;
        const { dpr, width, height } = f;
        gl.useProgram(prog.p);
        gl.uniform3fv(at.uCam, cam.pos);
        gl.uniform3fv(at.uR, cam.r);
        gl.uniform3fv(at.uU, cam.u);
        gl.uniform3fv(at.uF, cam.f);
        gl.uniform2f(at.uShift, view.shift[0], view.shift[1]);
        gl.uniform2f(at.uRes, width, height);
        gl.uniform3f(at.uSafe, safeX * dpr, 70 * dpr, safeZ(view));
        gl.uniform4f(at.uText, ...shared.text);
        gl.uniform1f(at.uPx, dpr);
        gl.uniform1f(at.uTime, shared.time);
        gl.uniform2f(at.uPar, pointer.px, -pointer.py);
        gl.uniform3f(at.uPtr, ...shared.ptr);
        gl.uniform1f(at.uW, pic.w);
        gl.uniform1f(at.uVin, pic.vin);
        gl.uniform1f(at.uVout, pic.vout);
        const s = pic.slot;
        gl.uniform3f(at.uTint, ...(s ? s.tint : ([0, 0, 0] as const)));
        gl.uniform3f(at.uGlow, ...(s ? s.colours.glow : datumColours.glow));
        gl.uniform1f(at.uGlowOn, s && !s.full ? 1 : 0);
        gl.uniform4f(at.uCloud, ...shared.cloud);
        gl.uniform2f(at.uHand, ...shared.hand);
        gl.uniform1f(at.uLight, shared.light);
        gl.uniform1f(at.uDust, DUST_AT[quality]);
        gl.uniform1f(at.uFade, pic.fade);
        gl.uniform4f(at.uBand, ...shared.band);
        gl.uniform1f(at.uRamp, shared.ramp);
        gl.uniform4f(at.uClip, ...clipBox);
        gl.uniform1f(at.uClipF, feather);
        if (s?.full && s.module) s.module.upload(gl, prog.at);
        if (prog === genericFull) gl.uniform1f(prog.at.uPlan, s ? 0 : plan);
        gl.bindVertexArray(emptyVao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };

      interface Shared {
        time: number;
        text: [number, number, number, number];
        /** The light era's ramp bands on screen (device px from the top), and which light era. */
        band: readonly [number, number, number, number];
        ramp: number;
        ptr: [number, number, number];
        cloud: [number, number, number, number];
        /** The hand-over in flight (or the fold) and how far from the plan's centre its pieces land (floor.ts `uHand`). */
        hand: [number, number];
        light: number;
      }

      const poseOf = (s: Slot | null, narrow: boolean): Pose => (s?.full && s.module ? (narrow && s.module.poseMobile) || s.module.pose : BASE_POSE);
      const eraFrame = (s: Slot, w: number, c: number, base: Omit<EraFrame, "w" | "stages" | "progress">): EraFrame => ({
        ...base,
        w,
        stages: stages(w),
        progress: clamp01((c - s.ext.top) / Math.max(1, s.ext.bot - s.ext.top)),
      });
      /**
       * How clear of text a screen y is (phones): props are gone before text reaches them. In its slot, a prop is seen
       * only inside the slot's box, fading out at its edge as the floor does.
       */
      const clearOf = (narrow: boolean, box: SlotRect | null) => (y: number) => {
        if (!narrow) return 1;
        if (box) return ss(box.top - 8, box.top + 28, y) * (1 - ss(box.top + box.height - 28, box.top + box.height + 8, y));
        const sy = lastY;
        let u = 0;
        const top = sy - lift;
        for (const [a, b] of runs) u = Math.max(u, ss(a - top - 56, a - top + 8, y + 40) * (1 - ss(b - top - 8, b - top + 56, y + 40)));
        return 1 - u;
      };

      const render = (f: StageFrame): boolean => {
        const { width, height, dpr, still } = f;
        // Docked: the box fitted to the era's model once it is in (the stage shows only then).
        const model = fixed?.model?.parts;
        let view = fixed ? (lib && fixed.module?.model && modelReady(fixed, false) ? lib.dockFit(model!.hi ?? model!.lo!, fixed.module.model.draw, poseOf(fixed, false), dockView(width / dpr, height / dpr)) : dockView(width / dpr, height / dpr)) : viewFor(width / dpr, height / dpr);
        const narrow = !fixed && view.width < NARROW;
        if (narrow !== lastNarrow) {
          lastNarrow = narrow;
          loadedPair = "";
          snap = true;
        }
        const gap = f.time - lastTime;
        lastTime = f.time;
        const dt = Math.min(0.05, Math.max(0, gap));
        const nowMs = performance.now();
        const real = Math.min(0.25, Math.max(0, (nowMs - lastReal) / 1000));
        lastReal = nowMs;
        // The scroll, read once for the frame and before anything in it is written (motion/frame): every layout read
        // below (the slots, the modules' rows) comes before this frame's first write, and the chrome's readers that
        // run after it share the number rather than restyle the page again.
        const sy = (lastY = frameScrollY());
        const c = sy + vh / 2;
        // Below 900 px the canvas is part of the page (eras.css, `#work > .pk-era-stage`): placed over the screen as each
        // frame is drawn, a little taller than it, and scrolled with the page by the browser until the next frame, so the
        // scene never trails the text it stands among. `lift` is how far the canvas's top stands above the screen's.
        canvasH = height / dpr;
        if (glued()) {
          const over = height / dpr - vh;
          // Most of the margin ahead of the scroll, where a fast swipe brings the page in before the next frame (a light
          // era's ground is the canvas's there, so a bare strip would show the dark page); centred once still. Never past
          // the page's end: a canvas hanging below it would make the page longer.
          if (sy !== glueSy) {
            glueDir = Math.sign(sy - glueSy);
            glueAt = nowMs;
          } else if (nowMs - glueAt > GLUE_SETTLE) glueDir = 0;
          glueSy = sy;
          const ahead = glueDir > 0 ? 0.125 : glueDir < 0 ? 0.875 : 0.5;
          lift = Math.min(over, Math.max(over * ahead, height / dpr - (document.documentElement.scrollHeight - sy)));
          // Whole pixels: a canvas on a fractional offset is resampled, and its edges soften.
          const workTop = env.work.getBoundingClientRect().top;
          glueY = Math.round(-workTop - lift);
          lift = -workTop - glueY;
        } else {
          lift = 0;
          glueY = 0;
        }
        const fs = fold.at(sy, vh, view, still || !!fixed);
        let more = fs.easing;
        heroRatio = 0;
        anchorTo(null, view, f);

        // Fetch the modules of eras within reach.
        for (const s of slots) {
          if (s.requested) continue;
          const dist = Math.max(s.ext.top - (sy + vh), sy - s.ext.bot, 0);
          if (fixed ? s === fixed : dist <= NEAR * vh) request(s);
        }

        // The pointer, eased.
        const kp = snap ? 1 : 1 - Math.exp(-dt / POINTER_FOLLOW);
        pointer.px += (pointer.tpx - pointer.px) * kp;
        pointer.py += (pointer.tpy - pointer.py) * kp;
        pointer.on += (pointer.ton - pointer.on) * kp;
        if (!still && Math.abs(pointer.tpx - pointer.px) + Math.abs(pointer.tpy - pointer.py) + Math.abs(pointer.ton - pointer.on) > 0.002) more = true;

        // A kill dips the light, Back brings it back.
        let dim = 1;
        if (!still && kill) {
          const t = nowMs - kill.start;
          dim = killAt(t, kill.total).light;
          // The page is under the cover from here: nothing drawn now would be seen.
          if (t >= kill.lead) paused = true;
          more = true;
        } else if (!still && relight) {
          const b = backAt(nowMs - relight.start, relight.total);
          dim = b.light;
          if (b.done) relight = null;
          else more = true;
        }

        const time = quality === 0 ? 0 : f.shaderTime;
        const text: [number, number, number, number] = [-1e5, -1e5, -1e5, -1e5];
        if (narrow) {
          let n = 0;
          for (const [a, b] of runs) {
            if (b - sy > -80 && a - sy < vh + 80 && n < 2) {
              text[n * 2] = (a - sy + lift) * dpr;
              text[n * 2 + 1] = (b - sy + lift) * dpr;
              n++;
            }
          }
        }
        // The light era nearest the viewport, if one is within two screens: its ramps, bound to its corridors.
        let light: Light | null = null;
        let lightDist = 2 * vh;
        for (const l of lights) {
          const d = Math.max(l.top - (sy + vh), sy - l.bot, 0);
          if (d <= lightDist && !Number.isNaN(l.band[0] + l.band[3])) {
            light = l;
            lightDist = d;
          }
        }
        const band: readonly [number, number, number, number] =
          fixedLight >= 0 ? FULL_BAND : light ? (light.band.map((y) => (y - sy + lift) * dpr) as [number, number, number, number]) : NO_BAND;
        const ramp = fixedLight >= 0 ? fixedLight : (light?.index ?? 0);
        lit = light?.index ?? -1;
        const cursor = [pointer.x, pointer.y] as const;
        const base = { time: f.time, dt: still ? 0 : dt, real, still, quality, pointer: [0, 0, 0] as const, cursor, narrow, y: sy, top: lift };

        gl.viewport(0, 0, width, height);
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(true);
        gl.depthFunc(gl.ALWAYS);
        gl.disable(gl.BLEND);

        let shownProps: { slot: Slot; cam: Camera; view: View; alpha: number; frame: EraFrame }[] = [];
        cubes = 0;
        burstCubes = 0;
        chipCubes = 0;
        let wNow: number[];

        if (!still && !fixed) {
          // Builds and hand-overs, pure functions of scroll, eased so a jump reads as a quick scrub.
          const k = snap ? 1 : 1 - Math.exp(-dt / FOLLOW);
          for (const s of slots) {
            const target = wAt(s.ext, c, vh);
            s.w += (target - s.w) * k;
            if (Math.abs(target - s.w) > 0.0015) more = true;
            else s.w = target;
          }
          for (let j = 0; j < pairs; j++) {
            const target = hAt(hSpan(j > 0 ? slots[j - 1].ext : null, j < slots.length ? slots[j].ext : null, vh), c);
            hs[j] += (target - hs[j]) * k;
            if (Math.abs(target - hs[j]) > 0.0015) more = true;
            else hs[j] = target;
          }
          wNow = builds();
          // The hand-over in flight, or the last one passed; the object that is current.
          let pair = -1;
          for (let j = 0; j < pairs; j++) if (hs[j] > 0) pair = j;
          const h = pair >= 0 ? hs[pair] : 0;
          const flying = h > 0 && h < 1;
          // Below 900 px, a hand-over whose cloud comes up from under the screen (`origin`: the slot it leaves is a screen
          // or more above) stands its floor in the slot it lands in from the moment it starts, seen from that era's own
          // camera: the floor, the plan and what lands on it scroll with the page like any part of it, and only the
          // cubes rise into it. Not while the hero's cube is folding (it is drawn on the floor's anchor).
          const rise = (() => {
            if (!narrow || !flying || fs.h >= 0) return null;
            const [from, to] = [slotBox(pair), slotBox(pair + 1)];
            if (!from || !to) return null;
            const start = origin(pair, from, to, c);
            return start === from ? null : { start, to };
          })();
          let cur = rise ? pair + 1 : pair < 0 ? 0 : h >= 0.5 ? pair + 1 : pair;
          // Below 900 px, between hand-overs: once the slot of the era on stage has left the screen and the next one's is on
          // it, the next era's floor stands in its slot (its plan still empty), so the slot never scrolls in bare and its
          // floor never pops in as its hand-over starts; the same coming back up.
          if (narrow && !flying && fs.h < 0 && !slotShown(cur) && slotShown(cur + 1)) cur += 1;
          const curSlot = slotOf(cur);
          // The plan is coloured round the cube (fold.ts PLAN): neutral by the time Undrd's build reaches its hand-over,
          // coloured again as the last era's falls past its own, so no piece leaves or lands on a tinted tile.
          plan = 1 - (cur ? ss(0, FLOOR_FALL, slots[slots.length - 1].w) : ss(0, FLOOR_RISE, slots[0].w));
          waiting = unready(curSlot, narrow);
          // The cube's ratio holds until Undrd's pieces are in the air, so the drop lands on a frame full of them, not on a
          // bare plan.
          if ((pair < 0 || fs.h >= 0 || (pair === 0 && hs[0] < 0.15)) && wNow.slice(1).every((w) => w === 0)) heroRatio = fs.ratio;
          // Below 900 px the object stands in its slot; a hand-over's anchor moves from where its cloud comes from (`origin`)
          // to the slot it lands in, once its last cell has let go and before its first lands, so no piece at rest ever
          // slides.
          // With `rise` the floor stays in its slot and the cubes alone take the moving anchor (`cubeView`).
          let cubeView: View | null = null;
          cloud = null;
          if (rise) {
            cloud = lerpSlot(rise.start, rise.to, ss(STAGGER, 1 - STAGGER, h));
            cubeView = slotView(view.width, view.height, cloud);
            view = anchorTo(rise.to, view, f);
          } else if (narrow) {
            const [from, to] = [slotBox(flying ? pair : cur), flying ? slotBox(pair + 1) : null];
            view = anchorTo(from && to ? lerpSlot(origin(pair, from, to, c), to, ss(STAGGER, 1 - STAGGER, h)) : (from ?? to), view, f);
          }
          shot = { cam: null!, view, o: cur };

          // The camera leans toward each era's own view as it builds, and a little toward the pointer. Below 900 px it holds
          // the era's own view whatever its build, so the scene never slides or zooms in its slot as the page scrolls; it
          // moves only while a hand-over's cubes are all in the air (as the anchor does), from the era left to the one
          // arriving, so no piece at rest is ever seen from a moving camera.
          const turn = rise ? 1 : flying ? ss(STAGGER, 1 - STAGGER, h) : 0;
          const pose = narrow
            ? blendPoses([
                [poseOf(slotOf(flying ? pair : cur), true), 1 - turn],
                [poseOf(slotOf(pair + 1), true), turn],
              ])
            : blendPoses(slots.map((s) => [poseOf(s, narrow), ss(0, 1, s.w)] as const));
          pose.zoom *= fs.zoom;
          pose.yaw += pointer.px * POINTER_YAW * fs.par;
          pose.pitch -= pointer.py * POINTER_PITCH * fs.par;
          const cam = makeCamera(pose, view);
          shot.cam = cam;
          const fl = pointer.x >= 0 ? floorAt(cam, view, pointer.x, pointer.y + lift) : null;
          const ptr: [number, number, number] = fl ? [fl[0], fl[1], pointer.on] : [0, 0, 0];
          const glowOf = (o: number) => (slotOf(o)?.colours ?? datumColours).glow;
          const glow = pair >= 0 ? lerp3(glowOf(pair), glowOf(pair + 1), h) : datumColours.glow;
          const air = flying ? Math.sin(Math.PI * h) ** 0.7 : 0;
          const shared: Shared = { time, text, band, ramp, ptr, cloud: [glow[0], glow[1], glow[2], air], hand: flying ? [h, 2.5] : [Math.max(0, fs.h), 1.9], light: dim * fs.light };
          const frameBase = { ...base, pointer: ptr };

          // Each era's own state, for every era on stage.
          for (const s of slots) {
            if (!s.full || !s.module) continue;
            if (s.w > 0.002 || s === curSlot) {
              const ef = eraFrame(s, s.w, c, frameBase);
              if (s.module.update(ef) && s.w > 0.002) more = true;
              if (s.props && s.w > 0.7) {
                const o = slots.indexOf(s) + 1;
                const touching = [o - 1, o].some((j) => hs[j] > 0 && hs[j] < 1);
                shownProps.push({ slot: s, cam, view, alpha: touching ? 0 : 1, frame: ef });
              }
            }
          }

          // 1. The current object's full program.
          const pic: Picture = { slot: curSlot, w: curSlot?.w ?? 0, vin: cur < 1 ? fs.vin0 : cur < pairs ? hs[cur - 1] : Math.min(hs[cur - 1], fs.vin10), vout: cur < pairs ? hs[cur] : 0, fade: 1 };
          setFloor(curSlot?.full ?? genericFull, pic, cam, view, f, shared);
          drawMeshes(pic, cam, view, f, shared);
          // 2. Any other era's seep, added over it.
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(false);
          for (const s of slots) {
            if (s === curSlot || s.w <= 0.002) continue;
            setFloor(s.seep ?? genericSeep, { slot: s, w: s.w, vin: 0, vout: 0, fade: 1 }, cam, view, f, shared);
          }
          gl.disable(gl.BLEND);
          gl.depthMask(true);
          // The hero's cube, laid into the plan or folded back before Roles.
          if (fs.h >= 0) {
            scissor(true);
            fold.draw(fs.h, { cam, view, f, safeX, text, band, ramp, light: shared.light, cover: created.samples > 1, plan, top: lift });
            scissor(false);
          }
          // 3. The cubes, while a hand-over is in flight, and an era's own while they fly.
          const voxelsOn = (burst: boolean, handover = false) => {
            const at = voxels.at;
            gl.useProgram(voxels.program);
            gl.depthFunc(gl.LESS);
            gl.uniform3fv(at.uCam, cam.pos);
            gl.uniform3fv(at.uR, cam.r);
            gl.uniform3fv(at.uU, cam.u);
            gl.uniform3fv(at.uF, cam.f);
            // A hand-over's cubes on their own anchor when they rise from under the screen (`rise`); an era's own on its floor.
            const shift = (handover && cubeView ? cubeView : view).shift;
            gl.uniform2f(at.uShift, shift[0], shift[1]);
            gl.uniform2f(at.uRes, width, height);
            gl.uniform1f(at.uH, h);
            gl.uniform1f(at.uTime, time);
            gl.uniform1f(at.uLift, narrow ? 0.8 : 1);
            gl.uniform1f(at.uBias, narrow ? 0 : 1);
              gl.uniform1f(at.uBurst, burst ? 1 : 0);
            gl.uniform3f(at.uFlash, ...lerp3(glow, [1, 1, 1], 0.35));
            const curSeep = curSlot ? ss(0, 0.5, curSlot.w) : 0;
            gl.uniform3f(at.uTint, ...lerp3([0, 0, 0], curSlot?.tint ?? [0, 0, 0], curSeep));
            gl.uniform3f(at.uSafe, safeX * dpr, 70 * dpr, safeZ(view));
            gl.uniform4f(at.uText, ...text);
            gl.uniform1f(at.uPx, dpr);
            gl.uniform4f(at.uBand, ...band);
            gl.uniform1f(at.uRamp, ramp);
          };
          if (flying) {
            const key = `${pair}:${objectId(pair, narrow)}:${objectId(pair + 1, narrow)}:${narrow}`;
            if (key !== loadedPair || !loaded) {
              const a = leaving(pair, narrow);
              const b = objectVoxels(pair + 1, narrow).inn;
              loaded = { a, b, pairs: pairUp(a, b, narrow) };
              voxels.load(pairData.subarray(0, fillPair(a, b, loaded.pairs, seeds, pairData) * STRIDE));
              loadedPair = key;
            }
            const n = loaded.pairs.length;
            voxelsOn(false, true);
            voxels.draw(n);
            cubes = n;
            if (quality > 0) more = true;
          }
          for (const s of slots) {
            const thrown = s.w > 0.002 ? s.module?.burst?.(modelReady(s, narrow) ? modelCut(s, narrow) : undefined) : undefined;
            if (!thrown?.count) continue;
            // Below 900 px an era's own cubes are drawn round the slot on stage, so another era's (Leo's morph, scrolled
            // away from mid-run) would fly in the wrong slot: its own is off screen by then, and so are they.
            if (narrow && s !== curSlot) continue;
            const pairH = thrown.h;
            voxelsOn(pairH === undefined);
            if (thrown.chips) chipCubes += thrown.count;
            else if (pairH === undefined) burstCubes += thrown.count;
            else {
              gl.uniform1f(voxels.at.uH, pairH);
              cubes += thrown.count;
            }
            scissor(true);
            voxels.drawBurst(thrown.data, thrown.count);
            scissor(false);
            more = true;
          }
        } else {
          // Reduced motion: one still frame per era, fully built, cross-faded when the era under the centre changes.
          // Docked: the one era at its peak, live (its time, its toy, the pointer and a kill's dip) unless motion is reduced.
          const live = !!fixed && !still;
          const base0 = view;
          plan = 1;
          let under = -1;
          if (fixed) under = slots.indexOf(fixed);
          else
            slots.forEach((s, i) => {
              if (c > s.ext.top - 0.4 * vh && c < s.ext.bot + 0.3 * vh) under = i;
            });
          if (snap) {
            RM.from = RM.to = under;
            RM.f = 1;
          } else if (under !== RM.to) {
            RM.from = RM.to;
            RM.to = under;
            RM.f = 0;
          }
          if (RM.f < 1) {
            RM.f = Math.min(1, RM.f + (real * 1000) / eraCrossfade);
            more = true;
          }
          wNow = slots.map(() => 1);
          const shared: Shared = { time: live ? time : 0, text, band, ramp, ptr: [0, 0, 0], cloud: [0, 0, 0, 0], hand: [0, 2.5], light: (live ? dim : 1) * fs.light };
          const picture = (i: number, alpha: number, blend: boolean) => {
            const s = i >= 0 ? slots[i] : null;
            // Below 900 px, in its own slot: the plan in the hero's above Work, in the close's below it.
            const o = s ? i + 1 : c < (slots[0]?.ext.top ?? 0) ? 0 : slots.length + 1;
            const view = narrow ? anchorTo(slotBox(o), base0, f) : base0;
            const pose = { ...poseOf(s, narrow) };
            if (live) {
              pose.yaw += pointer.px * POINTER_YAW;
              pose.pitch -= pointer.py * POINTER_PITCH;
            }
            const cam = makeCamera(pose, view);
            shot = { cam, view, o };
            if (live) {
              const fl = pointer.x >= 0 ? floorAt(cam, view, pointer.x, pointer.y + lift) : null;
              shared.ptr = fl ? [fl[0], fl[1], pointer.on] : [0, 0, 0];
            }
            if (blend) {
              gl.enable(gl.BLEND);
              gl.blendColor(0, 0, 0, alpha);
              gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
            } else gl.disable(gl.BLEND);
            if (s?.full && s.module) {
              const ef = eraFrame(s, 1, c, live ? { ...base, pointer: shared.ptr } : base);
              if (s.module.update(ef) && live) more = true;
              if (s.props) shownProps.push({ slot: s, cam, view, alpha, frame: ef });
            }
            const at: Picture = { slot: s, w: s ? 1 : 0, vin: s ? 1 : fs.vin0, vout: 0, fade: 1 };
            setFloor(s?.full ?? genericFull, at, cam, view, f, shared);
            drawMeshes(at, cam, view, f, shared);
          };
          if (RM.f < 1) picture(RM.from, 1 - RM.f, false);
          picture(RM.to, RM.f, RM.f < 1);
          waiting = unready(slots[RM.to] ?? null, narrow);
          gl.disable(gl.BLEND);
        }

        gl.bindVertexArray(null);

        // Props: what stands on the floor, from the era's own picture, seen only in its slot below 900 px. The slots are
        // read before any prop is written: a read after a write would lay the page out again mid-frame.
        const boxes = slots.map((s, i) => (narrow && shownProps.some((p) => p.slot === s) ? slotBox(i + 1) : null));
        slots.forEach((s, i) => {
          const shown = shownProps.find((p) => p.slot === s);
          if (shown) s.props!.place(shown.cam, shown.view, shown.frame, shown.alpha, clearOf(narrow, boxes[i]));
          else s.props?.hide();
        });
        shownProps = [];

        // --w for each era's type accents (1 under reduced motion: every accent in full), and the builds for the readout.
        // Never on the section: an inline style there restyles everything in it, on every frame of a build. The header's
        // own elements take it scrubbed, to two places (a finer step changes nothing that can be seen), and the rows take
        // it as a state that changes once (`data-built`, eased in CSS).
        // The header only while it is on screen itself: some accents change a title's width, and a title re-laid out
        // off screen above would move what the visitor is reading (a deep link lands, and stays, where it landed); and
        // a build falls while its header is far above, and on a phone rises while it is still below, frames of layout
        // nobody sees. Docked, the page's own `--w` (1) stands, and the chrome reports no builds.
        // Below 900 px the header steps as the rows do: a scrubbed title was restyled, re-laid out and re-rastered on
        // every frame of a build (its font axes, stroke, shadows and glow), the frames a phone dropped while scrolling.
        // There the header takes the same state as its rows (`data-built` on `.pk-era__head`; eras.css eases `--w` into
        // its marks), written while the header is on screen or up to two screens below, where it steps unseen before it
        // comes in, and never while it is above (a title re-laid out there would move what the visitor is reading).
        const stepped = phone();
        slots.forEach((s, i) => {
          if (fixed || !s.marks.length) return;
          const built = wNow[i] >= BUILT_AT;
          // Only while the section is near the screen: a stage that starts before the page's scroll is restored (Back)
          // draws a frame at the top, and must not take the rows of the era the visitor returns to through 0 and back.
          const near = s.ext.bot > sy - 0.1 * vh && s.ext.top < sy + 1.1 * vh;
          if (near && built !== s.built) {
            s.built = built;
            s.el.dataset.built = built ? "1" : "0";
          }
          if (stepped) {
            // A scrub written from 900 px up (a window narrowed, a tablet turned) would hold the marks over the state.
            if (s.written) {
              s.written = "";
              for (const el of s.marks) el.style.removeProperty("--w");
            }
            const ahead = s.headExt.bot > sy - 0.1 * vh && s.headExt.top < sy + 2 * vh;
            if (s.head && ahead && built !== s.headBuilt) {
              s.headBuilt = built;
              s.head.dataset.built = built ? "1" : "0";
            }
            return;
          }
          const v = wNow[i].toFixed(2);
          const onScreen = s.headExt.bot > sy - 0.1 * vh && s.headExt.top < sy + 1.1 * vh;
          if (onScreen && v !== s.written) {
            s.written = v;
            for (const el of s.marks) el.style.setProperty("--w", v);
          }
        });
        if (!fixed) chromeState.setBuilds(wNow.map((w) => Math.round(w * BUILD_STEP) / BUILD_STEP));
        snap = false;
        return more;
      };

      const draw = (f: StageFrame): void | false => {
        if (!workVisible || paused) return false;
        const t0 = performance.now();
        const ratio = quality === 2 && heroRatio ? heroRatio : dprAt(quality);
        created.setMaxDpr(ratio);
        // A big buffer (the hero's ratio on a large screen: 2880x1800 is 166 MB at 4x) multisamples at 2x.
        const px = (f.width / f.dpr) * (f.height / f.dpr) * Math.min(window.devicePixelRatio || 1, ratio) ** 2;
        created.setSamples(px > 4e6 ? Math.min(2, samplesAt(quality)) : samplesAt(quality));
        timer?.begin();
        const more = created.redraw(() => render(f));
        glue();
        timer?.end();
        frames++;
        // The frame counts (and the canvas shows) once the era on stage is drawn whole, its module and its model in, or the
        // settle cap has passed: a remount (Back) never shows the generic plan and then pops the era in. Docked, the page
        // keeps its plate until the era's own module and model draw it, framed (lib.dockFit).
        const ready = !waiting || (!fixed && performance.now() - born > killTokens.settleCap);
        if (!drawnOnce && ready) {
          drawnOnce = true;
          show();
        }
        markLight(lit);
        if (ready) env.onDrawn();
        const gpu = timer?.drain() ?? { latest: null, all: [] };
        // Quality ladder: judged on what a frame costs, not on how often the browser asked for one.
        const gap = f.time - (lastLadder || f.time);
        lastLadder = f.time;
        const moved = lastY !== ladderY;
        ladderY = lastY;
        // Not while the hero's cube is drawn: those frames run at the cube's ratio, which the ladder does not set, and a
        // step down mid-fold would change the resolution under the hand-off.
        // Nor just after a module, a model or a cut has landed: a one-time load's hitch is not what the scene costs.
        // A frame not judged starts the window over, so a late-frame streak never spans a gap the ladder did not see.
        if (performance.now() >= quietUntil && !f.still && !pinned && !heroRatio && (quality > 0 || ladder.trialing) && gap > 0) {
          const verdict = ladder.push({ interval: gap, cpu: performance.now() - t0, gpu: gpu.latest, moved }, quality > 0);
          if (verdict === "down" && quality > 0) quality = (quality - 1) as QualityLevel;
          else if (verdict === "up" && quality < 2) quality = (quality + 1) as QualityLevel;
          // The session keeps a level only once it is settled: a trial's step is this ladder's to judge, and a stage
          // made meanwhile (Back, a restored context) starts a fresh ladder that would never put it back.
          if (!ladder.trialing) sessionQuality = quality;
        } else ladder.reset();
        // Under reduced motion the stage draws only when asked: keep asking while the cross-fade runs.
        if (f.still && more) created.invalidate();
        return more ? undefined : false;
      };
      let lastLadder = 0;
      /** The scroll position at the last frame the ladder saw: a frame it moved in is scroll activity. */
      let ladderY = 0;
      let quietUntil = 0;

      // The test hook (`?perf` only) is its own chunk: no page without the flag downloads it.
      if (options.perf) {
        void import("./hook").then(({ installHook }) => {
          if (disposed) return;
          installHook({
            builds,
            h: () => [...hs],
            cubes: () => cubes,
            burst: () => burstCubes,
            chips: () => chipCubes,
            pair: () => fold.pair() ?? (loaded && loadedPair ? { ...loaded, h: hs[+loadedPair.split(":")[0]] } : null),
            frames: () => frames,
            quality: () => quality,
            work: env.work,
            sections: env.sections,
            loaded: () => slots.filter((s) => s.full).map((s) => s.id),
            state: (id) => slots.find((s) => s.id === id && s.full)?.module?.debug?.() ?? null,
            gl,
            frame: (): StageFrame => ({ time: lastTime, shaderTime: lastTime, width: gl.drawingBufferWidth, height: gl.drawingBufferHeight, dpr: gl.drawingBufferWidth / Math.max(1, canvas.clientWidth), still: false }),
            render: (f) => {
              created.redraw(() => void render(f));
              glue();
            },
            // On screen, as the tests read the page: the canvas's own coordinates less its lift.
            anchor: () => anchor && { ...anchor, top: anchor.top - lift },
            cloud: () => cloud && { ...cloud, top: cloud.top - lift },
            bounds: () => {
              if (!shot?.cam) return null;
              const { cam, view, o } = shot;
              let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
              for (const v of objectVoxels(o, lastNarrow ?? false).inn)
                for (const k of [-0.5, 0.5]) {
                  const q = project(cam, view, v.p[0] + v.s[0] * k, v.p[1] + v.s[1] * k, v.p[2] + v.s[2] * k);
                  [x0, y0, x1, y1] = [Math.min(x0, q.x), Math.min(y0, q.y), Math.max(x1, q.x), Math.max(y1, q.y)];
                }
              return Number.isFinite(x0) ? { left: x0, top: y0 - lift, right: x1, bottom: y1 - lift } : null;
            },
            pause: (on) => {
              paused = on;
              if (!on) wake();
            },
          });
        });
      }

      teardown = () => {
        closeGate();
        visibility.disconnect();
        resized.disconnect();
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("pointermove", onMove);
        root.removeEventListener("pointerleave", onLeave);
        window.removeEventListener("resize", onResize);
        window.removeEventListener(KILL_EVENT, onKill);
        window.removeEventListener("pk:era-toy", onToy);
        window.clearTimeout(killTimer);
        window.clearTimeout(settled);
        for (const s of slots) {
          s.props?.dispose();
          for (const el of s.marks) el.style.removeProperty("--w");
          if (s.built !== null) delete s.el.dataset.built;
          if (s.headBuilt !== null && s.head) delete s.head.dataset.built;
        }
        markLight(-1);
        chromeState.setBuilds(null);
        if (options.perf) delete window.__pkEra;
        timer?.dispose();
        voxels.dispose();
        fold.dispose();
        for (const s of slots) for (const set of Object.values(s.model?.sets ?? {})) set.dispose();
        meshes?.dispose();
        if (!gl.isContextLost()) {
          for (const p of [genericFull, genericSeep, ...slots.flatMap((s) => [s.full, s.seep])]) if (p) gl.deleteProgram(p.p);
          gl.deleteVertexArray(emptyVao);
        }
        canvas.removeAttribute("data-shown");
        env.props.removeAttribute("data-shown");
      };

      show();
      created.start(draw);
      return true;
    },
    dispose() {
      disposed = true;
      abort.abort(stage?.contextLost ? "context-lost" : "disposed");
      teardown?.();
      teardown = null;
      stage?.dispose();
      stage = null;
    },
  };
}
