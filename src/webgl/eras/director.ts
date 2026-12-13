/**
 * The era stage's director (spec #28, 5.1 to 5.8). It owns the canvas under Work: it reads the scroll and the
 * pointer, computes every era's build and every hand-over's `h`, blends the camera, chooses what to draw each frame,
 * loads era modules as their sections come near, runs the quality ladder, parks the loop when nothing moves, draws
 * still frames under reduced motion, answers a kill and a Back, and places the props.
 *
 * Each frame draws, at most:
 * 1. the full program of the object that is current (the leaving era's until `h = 0.5`, the arriving one's after: no
 *    cell of either is at rest between 0.28 and 0.72, so the switch cannot be seen);
 * 2. the seep-only program of any other era whose build is above zero, added over it;
 * 3. the cubes, only while a hand-over is in flight.
 *
 * This module and its imports are the era stage's chunk, fetched only where the stage runs (never in the css tier).
 */
import { career, type ChapterId } from "@/content/career";
import { chromeState } from "@/components/chrome/chromeState";
import { backClock, KILL_EVENT, type KillDetail } from "@/motion/kill";
import { eraCrossfade } from "@/motion/tokens";
import { BASE, hexToRgb, type Rgb } from "@/theme/eras";
import { createLadder } from "../core/ladder";
import { createGpuTimer } from "../core/perf";
import { linkProgram, uniformLocations } from "../core/program";
import { createStage, type Stage, type StageFrame } from "../core/stage";
import type { QualityLevel, SceneRenderer } from "../core/types";
import { backAt, killAt } from "../scene/killFx";
import { clamp01, hAt, hSpan, ss, stages, wAt, type Extent } from "./build";
import { BASE_POSE, blendPoses, floorAt, makeCamera, NARROW, POINTER_PITCH, POINTER_YAW, viewFor, type Camera, type Pose, type View } from "./camera";
import { FLOOR_UNIFORMS, FLOOR_VERTEX, floorFragment, type FloorUniform } from "./floor";
import { ERA_MODULES, eraColours, eraTint } from "./registry";
import type { EraColours, EraFrame, EraGlsl, EraModule, EraProps, EraVoxels, Vox } from "./types";
import { createVoxelPass, datumVoxels, fillPair, poolSeeds, poolSize, STRIDE } from "./voxels";

/** The chunk's marker: the css tier must never download it (e2e/tiers and e2e/eras check). */
const MARKER = "pk-era-stage:module";

/** Opaque, no MSAA, a depth buffer for the cubes, no stencil, and no context at all rather than a software one. */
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

/** Pixel-ratio cap by quality: the text is DOM, so the floor can be softer than the page (spec 8). */
const DPR_AT: Record<QualityLevel, number> = { 2: 1.25, 1: 1, 0: 1 };
/** Dust layers by quality. */
const DUST_AT: Record<QualityLevel, number> = { 2: 2, 1: 1, 0: 0 };
/** Builds and hand-overs ease toward the scroll with this time constant (s), so a jump reads as a quick scrub. */
const FOLLOW = 0.07;
/** The pointer's easing (s). */
const POINTER_FOLLOW = 0.12;
/** An era module is fetched once its section is this many viewports from the screen. */
const NEAR = 1.5;
/** Builds are reported to the chrome to this step. */
const BUILD_STEP = 100;

/** The quality this session has settled at: the ladder only steps down. */
let sessionQuality: QualityLevel = 2;

/** What the director needs from the page. */
export interface EraEnv {
  work: HTMLElement;
  /** The era sections, in chapter order. */
  sections: readonly HTMLElement[];
  /** The props layer. */
  props: HTMLElement;
  /** The canvas holds a frame for where the page is (or there is nothing of Work to draw). */
  onDrawn(): void;
}

interface Program {
  p: WebGLProgram;
  at: Record<string, WebGLUniformLocation | null>;
}

interface Slot {
  id: ChapterId;
  el: HTMLElement;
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
  /** The last `--w` written on the section. */
  written: string;
}

/** What a floor pass is told about the object it draws. */
interface Picture {
  slot: Slot | null;
  w: number;
  vin: number;
  vout: number;
  fade: number;
}

declare global {
  interface Window {
    /** The era stage's test hook, present only with `?perf`. */
    __pkEra?: {
      builds: number[];
      h: number[];
      /** Cubes drawn in the last frame. */
      cubes: number;
      frames: number;
      /** The era under the viewport's centre, 1..9, or 0 on the bare floor (and outside Work). */
      era: number;
      quality: QualityLevel;
      /** Era modules linked and drawing. */
      loaded: ChapterId[];
      /** GPU ms per frame by timer query, n frames at the current position (-1 without the extension). */
      gpu(n?: number): Promise<number>;
    };
  }
}

/** Links one floor program: `full`, or the era's seep alone. Null on failure. */
async function floorProgram(gl: WebGL2RenderingContext, glsl: EraGlsl | null, full: boolean, extra: readonly string[], label: string, signal: AbortSignal): Promise<Program | null> {
  const p = await linkProgram(gl, FLOOR_VERTEX, floorFragment(glsl, full), `${label} ${full ? "floor" : "seep"}`, signal);
  if (!p || gl.isContextLost()) return null;
  return { p, at: uniformLocations(gl, p, [...FLOOR_UNIFORMS, ...extra]) };
}

const lerp3 = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const GROUND = hexToRgb(BASE.ground);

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
      const created = createStage(canvas, { attributes: eraAttributes(), maxDpr: DPR_AT[quality] });
      if (!created) return false;
      stage = created;
      const gl = created.gl;
      const signal = abort.signal;
      const [genericFull, genericSeep, voxels] = await Promise.all([
        floorProgram(gl, null, true, [], "era generic", signal),
        floorProgram(gl, null, false, [], "era generic", signal),
        createVoxelPass(gl, signal),
      ]);
      if (disposed || !genericFull || !genericSeep || !voxels) {
        for (const p of [genericFull, genericSeep]) if (p && !gl.isContextLost()) gl.deleteProgram(p.p);
        voxels?.dispose();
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

      const slots: Slot[] = career.chapters.map((ch, i) => ({
        id: ch.id,
        el: env.sections[i],
        ext: { top: 0, bot: 0 },
        w: 0,
        colours: eraColours(ch.id),
        tint: eraTint(ch.id),
        requested: false,
        module: null,
        full: null,
        seep: null,
        props: null,
        written: "",
      }));
      const datumColours = eraColours(null);
      /** Object o: 0 and 10 the bare floor, 1..9 the eras. */
      const slotOf = (o: number): Slot | null => (o >= 1 && o <= slots.length ? slots[o - 1] : null);
      const pairs = slots.length + 1;
      const hs = new Array<number>(pairs).fill(0);

      // ---------------------------------------------------------------- measuring the page
      let vh = window.innerHeight;
      let safeX = 0;
      let runs: [number, number][] = [];
      const measure = () => {
        const sy = window.scrollY;
        vh = window.innerHeight;
        for (const s of slots) {
          const r = s.el.getBoundingClientRect();
          s.ext.top = r.top + sy;
          s.ext.bot = r.bottom + sy;
        }
        const column = env.sections[0]?.querySelector(".pk-era__col")?.getBoundingClientRect();
        safeX = column ? column.right + 30 : 0;
        const run = (a: Element | null | undefined, b: Element | null | undefined): [number, number][] =>
          a && b ? [[a.getBoundingClientRect().top + sy, b.getBoundingClientRect().bottom + sy]] : [];
        const head = env.work.querySelector(":scope > .shell");
        const roles = document.getElementById("roles");
        runs = [
          ...run(head, head),
          ...env.sections.flatMap((s) => run(s.querySelector(".pk-era__meta"), s.querySelector(".pk-era__col"))),
          ...run(roles, roles),
        ];
      };
      measure();

      // ---------------------------------------------------------------- inputs
      const pointer = { x: -1, y: -1, px: 0, py: 0, tpx: 0, tpy: 0, on: 0, ton: 0 };
      let workVisible = (() => {
        const r = env.work.getBoundingClientRect();
        return r.bottom > 0 && r.top < window.innerHeight;
      })();
      let snap = true;
      let paused = false;
      let kill: { start: number; total: number; lead: number } | null = null;
      let relight: { start: number; total: number } | null = null;
      const back = backClock();
      if (back && performance.now() - back.at < back.total) relight = { start: back.at, total: back.total };

      const wake = () => {
        if (workVisible && !paused) created.invalidate();
      };
      const show = () => {
        const on = workVisible && drawnOnce;
        canvas.style.visibility = on ? "visible" : "hidden";
        env.props.style.visibility = on ? "visible" : "hidden";
      };
      const onScroll = () => wake();
      const onMove = (event: PointerEvent) => {
        if (event.pointerType === "touch") return;
        pointer.x = event.clientX;
        pointer.y = event.clientY;
        pointer.tpx = (event.clientX / window.innerWidth) * 2 - 1;
        pointer.tpy = (event.clientY / window.innerHeight) * 2 - 1;
        pointer.ton = 1;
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
      const visibility = new IntersectionObserver((entries) => {
        const was = workVisible;
        for (const e of entries) workVisible = e.isIntersecting;
        if (workVisible && !was) snap = true;
        show();
        if (!workVisible) env.onDrawn();
        wake();
      });
      visibility.observe(env.work);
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
      const request = (slot: Slot) => {
        slot.requested = true;
        const load = ERA_MODULES[slot.id];
        if (!load) return;
        load()
          .then(async (factory) => {
            if (disposed) return;
            const mod = factory();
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
            slot.ext.lead = mod.lead;
            slot.ext.tail = mod.tail;
            slot.props = mod.props?.(env.props) ?? null;
            snap = true;
            wake();
          })
          .catch((error: unknown) => console.error(`[webgl] era ${slot.id}`, error));
      };

      // ---------------------------------------------------------------- objects as voxels
      const voxelCache = new Map<string, EraVoxels>();
      /** The id of object o as the voxel pass sees it: a module's object only once its programs draw it. */
      const objectId = (o: number) => {
        const s = slotOf(o);
        return s ? `${s.id}${s.full ? "" : ":fallback"}` : "datum";
      };
      const objectVoxels = (o: number, narrow: boolean): EraVoxels => {
        const key = `${objectId(o)}:${narrow}`;
        let v = voxelCache.get(key);
        if (!v) {
          const s = slotOf(o);
          v = s?.full && s.module ? s.module.voxels(narrow) : { inn: datumVoxels(narrow, (s?.colours ?? datumColours).flight, o + 1) };
          voxelCache.set(key, v);
        }
        return v;
      };
      const leaving = (o: number, narrow: boolean): Vox[] => {
        const v = objectVoxels(o, narrow);
        return v.out ?? v.inn;
      };

      // ---------------------------------------------------------------- drawing
      let lastTime = 0;
      let lastReal = performance.now();
      let lastNarrow: boolean | null = null;
      let frames = 0;
      let cubes = 0;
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
        gl.uniform3f(at.uSafe, safeX * dpr, 70 * dpr, view.width < NARROW ? 0 : 0.72);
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
        gl.uniform1f(at.uHand, shared.hand);
        gl.uniform1f(at.uLight, shared.light);
        gl.uniform1f(at.uDust, DUST_AT[quality]);
        gl.uniform1f(at.uFade, pic.fade);
        if (s?.full && s.module) s.module.upload(gl, prog.at);
        gl.bindVertexArray(emptyVao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };

      interface Shared {
        time: number;
        text: [number, number, number, number];
        ptr: [number, number, number];
        cloud: [number, number, number, number];
        hand: number;
        light: number;
      }

      const poseOf = (s: Slot | null, narrow: boolean): Pose => (s?.full && s.module ? (narrow && s.module.poseMobile) || s.module.pose : BASE_POSE);
      const eraFrame = (s: Slot, w: number, c: number, base: Omit<EraFrame, "w" | "stages" | "progress">): EraFrame => ({
        ...base,
        w,
        stages: stages(w),
        progress: clamp01((c - s.ext.top) / Math.max(1, s.ext.bot - s.ext.top)),
      });
      /** How clear of text a screen y is (phones): props are gone before text reaches them. */
      const clearOf = (narrow: boolean) => (y: number) => {
        if (!narrow) return 1;
        const sy = window.scrollY;
        let u = 0;
        for (const [a, b] of runs) u = Math.max(u, ss(a - sy - 56, a - sy + 8, y + 40) * (1 - ss(b - sy - 8, b - sy + 56, y + 40)));
        return 1 - u;
      };

      const render = (f: StageFrame): boolean => {
        const { width, height, dpr, still } = f;
        const view = viewFor(width / dpr, height / dpr);
        const narrow = view.width < NARROW;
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
        const sy = window.scrollY;
        const c = sy + vh / 2;
        let more = false;

        // Fetch the modules of eras within reach.
        for (const s of slots) {
          if (s.requested) continue;
          const dist = Math.max(s.ext.top - (sy + vh), sy - s.ext.bot, 0);
          if (dist <= NEAR * vh) request(s);
        }

        // The pointer, eased.
        const kp = snap ? 1 : 1 - Math.exp(-dt / POINTER_FOLLOW);
        pointer.px += (pointer.tpx - pointer.px) * kp;
        pointer.py += (pointer.tpy - pointer.py) * kp;
        pointer.on += (pointer.ton - pointer.on) * kp;
        if (!still && Math.abs(pointer.tpx - pointer.px) + Math.abs(pointer.tpy - pointer.py) + Math.abs(pointer.ton - pointer.on) > 0.002) more = true;

        // A kill dips the light, Back brings it back.
        let light = 1;
        if (!still && kill) {
          const t = nowMs - kill.start;
          light = killAt(t, kill.total).light;
          // The page is under the cover from here: nothing drawn now would be seen.
          if (t >= kill.lead) paused = true;
          more = true;
        } else if (!still && relight) {
          const b = backAt(nowMs - relight.start, relight.total);
          light = b.light;
          if (b.done) relight = null;
          else more = true;
        }

        const time = quality === 0 ? 0 : f.shaderTime;
        const text: [number, number, number, number] = [-1e5, -1e5, -1e5, -1e5];
        if (narrow) {
          let n = 0;
          for (const [a, b] of runs) {
            if (b - sy > -80 && a - sy < vh + 80 && n < 2) {
              text[n * 2] = (a - sy) * dpr;
              text[n * 2 + 1] = (b - sy) * dpr;
              n++;
            }
          }
        }
        const base = { time: f.time, dt: still ? 0 : dt, real, still, quality, pointer: [0, 0, 0] as const, narrow };

        gl.viewport(0, 0, width, height);
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(true);
        gl.depthFunc(gl.ALWAYS);
        gl.disable(gl.BLEND);

        let shownProps: { slot: Slot; cam: Camera; alpha: number; frame: EraFrame }[] = [];
        cubes = 0;
        let wNow: number[];

        if (!still) {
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
          const cur = pair < 0 ? 0 : h >= 0.5 ? pair + 1 : pair;
          const curSlot = slotOf(cur);

          // The camera leans toward each era's own view, and a little toward the pointer.
          const pose = blendPoses(slots.map((s) => [poseOf(s, narrow), ss(0, 1, s.w)] as const));
          pose.yaw += pointer.px * POINTER_YAW;
          pose.pitch -= pointer.py * POINTER_PITCH;
          const cam = makeCamera(pose, view);
          const fl = pointer.x >= 0 ? floorAt(cam, view, pointer.x, pointer.y) : null;
          const ptr: [number, number, number] = fl ? [fl[0], fl[1], pointer.on] : [0, 0, 0];
          const glowOf = (o: number) => (slotOf(o)?.colours ?? datumColours).glow;
          const glow = pair >= 0 ? lerp3(glowOf(pair), glowOf(pair + 1), h) : datumColours.glow;
          const air = flying ? Math.sin(Math.PI * h) ** 0.7 : 0;
          const shared: Shared = { time, text, ptr, cloud: [glow[0], glow[1], glow[2], air], hand: flying ? h : 0, light };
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
                shownProps.push({ slot: s, cam, alpha: touching ? 0 : 1, frame: ef });
              }
            }
          }

          // 1. The current object's full program.
          const pic: Picture = { slot: curSlot, w: curSlot?.w ?? 0, vin: cur > 0 ? hs[cur - 1] : 1, vout: cur < pairs ? hs[cur] : 0, fade: 1 };
          setFloor(curSlot?.full ?? genericFull, pic, cam, view, f, shared);
          // 2. Any other era's seep, added over it.
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE);
          gl.depthMask(false);
          for (const s of slots) {
            if (s === curSlot || s.w <= 0.002) continue;
            setFloor(s.seep ?? genericSeep, { slot: s, w: s.w, vin: 0, vout: 0, fade: 1 }, cam, view, f, shared);
          }
          gl.disable(gl.BLEND);
          gl.depthMask(true);
          // 3. The cubes, while a hand-over is in flight.
          if (flying) {
            const n = poolSize(narrow);
            const key = `${pair}:${objectId(pair)}:${objectId(pair + 1)}:${narrow}`;
            if (key !== loadedPair) {
              fillPair(leaving(pair, narrow), objectVoxels(pair + 1, narrow).inn, seeds, pairData);
              voxels.load(pairData.subarray(0, n * STRIDE));
              loadedPair = key;
            }
            const at = voxels.at;
            gl.useProgram(voxels.program);
            gl.depthFunc(gl.LESS);
            gl.uniform3fv(at.uCam, cam.pos);
            gl.uniform3fv(at.uR, cam.r);
            gl.uniform3fv(at.uU, cam.u);
            gl.uniform3fv(at.uF, cam.f);
            gl.uniform2f(at.uShift, view.shift[0], view.shift[1]);
            gl.uniform2f(at.uRes, width, height);
            gl.uniform1f(at.uH, h);
            gl.uniform1f(at.uTime, time);
            gl.uniform1f(at.uLift, narrow ? 0.8 : 1);
            gl.uniform1f(at.uBias, narrow ? 0 : 1);
            gl.uniform1f(at.uAir, narrow ? 0.36 : 0.24);
            gl.uniform3f(at.uFlash, ...lerp3(glow, [1, 1, 1], 0.35));
            const curSeep = curSlot ? ss(0, 0.5, curSlot.w) : 0;
            gl.uniform3f(at.uGround, ...lerp3(GROUND, [GROUND[0] + (curSlot?.tint[0] ?? 0), GROUND[1] + (curSlot?.tint[1] ?? 0), GROUND[2] + (curSlot?.tint[2] ?? 0)], curSeep));
            gl.uniform3f(at.uSafe, safeX * dpr, 70 * dpr, narrow ? 0 : 0.72);
            gl.uniform4f(at.uText, ...text);
            gl.uniform1f(at.uPx, dpr);
            voxels.draw(n);
            cubes = n;
            if (quality > 0) more = true;
          }
        } else {
          // Reduced motion: one still frame per era, fully built, cross-faded when the era under the centre changes.
          let under = -1;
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
          const shared: Shared = { time: 0, text, ptr: [0, 0, 0], cloud: [0, 0, 0, 0], hand: 0, light: 1 };
          const picture = (i: number, alpha: number, blend: boolean) => {
            const s = i >= 0 ? slots[i] : null;
            const cam = makeCamera(poseOf(s, narrow), view);
            if (blend) {
              gl.enable(gl.BLEND);
              gl.blendColor(0, 0, 0, alpha);
              gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
            } else gl.disable(gl.BLEND);
            if (s?.full && s.module) {
              const ef = eraFrame(s, 1, c, base);
              s.module.update(ef);
              if (s.props) shownProps.push({ slot: s, cam, alpha, frame: ef });
            }
            setFloor(s?.full ?? genericFull, { slot: s, w: s ? 1 : 0, vin: 1, vout: 0, fade: 1 }, cam, view, f, shared);
          };
          if (RM.f < 1) picture(RM.from, 1 - RM.f, false);
          picture(RM.to, RM.f, RM.f < 1);
          gl.disable(gl.BLEND);
        }

        gl.bindVertexArray(null);

        // Props: what stands on the floor, from the era's own picture.
        const clear = clearOf(narrow);
        for (const s of slots) {
          const shown = shownProps.find((p) => p.slot === s);
          if (shown) s.props!.place(shown.cam, view, shown.frame, shown.alpha, clear);
          else s.props?.hide();
        }
        shownProps = [];

        // --w on each section (1 under reduced motion: every type accent in full), and the builds for the readout.
        // Only on the sections on screen: some accents change a title's width, and a section re-laid out off screen
        // above would move what the visitor is reading (a deep link lands, and stays, where it landed).
        slots.forEach((s, i) => {
          const v = wNow[i].toFixed(3);
          const onScreen = s.ext.bot > sy - 0.1 * vh && s.ext.top < sy + 1.1 * vh;
          if (onScreen && v !== s.written) {
            s.written = v;
            s.el.style.setProperty("--w", v);
          }
        });
        chromeState.setBuilds(wNow.map((w) => Math.round(w * BUILD_STEP) / BUILD_STEP));
        snap = false;
        return more;
      };

      const draw = (f: StageFrame): void | false => {
        if (!workVisible || paused) return false;
        const t0 = performance.now();
        created.setMaxDpr(DPR_AT[quality]);
        timer?.begin();
        const more = render(f);
        timer?.end();
        frames++;
        if (!drawnOnce) {
          drawnOnce = true;
          show();
        }
        env.onDrawn();
        const gpu = timer?.drain() ?? { latest: null, all: [] };
        // Quality ladder: judged on what a frame costs, not on how often the browser asked for one.
        const gap = f.time - (lastLadder || f.time);
        lastLadder = f.time;
        if (!f.still && !pinned && (quality > 0 || ladder.trialing) && gap > 0) {
          const verdict = ladder.push({ interval: gap, cpu: performance.now() - t0, gpu: gpu.latest }, quality > 0);
          if (verdict === "down" && quality > 0) quality = sessionQuality = (quality - 1) as QualityLevel;
          else if (verdict === "up" && quality < 2) quality = sessionQuality = (quality + 1) as QualityLevel;
        }
        // Under reduced motion the stage draws only when asked: keep asking while the cross-fade runs.
        if (f.still && more) created.invalidate();
        return more ? undefined : false;
      };
      let lastLadder = 0;

      if (options.perf) {
        window.__pkEra = {
          get builds() {
            return builds();
          },
          get h() {
            return [...hs];
          },
          get cubes() {
            return cubes;
          },
          get frames() {
            return frames;
          },
          get era() {
            const centre = window.innerHeight / 2;
            const box = env.work.getBoundingClientRect();
            if (box.top > centre || box.bottom <= centre) return 0;
            let n = 0;
            env.sections.forEach((s, i) => {
              if (s.getBoundingClientRect().top <= centre) n = i + 1;
            });
            return n;
          },
          get quality() {
            return quality;
          },
          get loaded() {
            return slots.filter((s) => s.full).map((s) => s.id);
          },
          async gpu(n = 30) {
            const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2") as { TIME_ELAPSED_EXT: number } | null;
            if (!ext) return -1;
            paused = true;
            const queries: WebGLQuery[] = [];
            const frame = (): StageFrame => ({ time: lastTime, shaderTime: lastTime, width: gl.drawingBufferWidth, height: gl.drawingBufferHeight, dpr: gl.drawingBufferWidth / Math.max(1, canvas.clientWidth), still: false });
            for (let i = 0; i < n; i++) {
              const q = gl.createQuery()!;
              gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
              render(frame());
              gl.endQuery(ext.TIME_ELAPSED_EXT);
              queries.push(q);
            }
            let total = 0;
            let got = 0;
            for (let tries = 0; tries < 300 && got < n; tries++) {
              await new Promise<void>((r) => requestAnimationFrame(() => r()));
              got = 0;
              total = 0;
              for (const q of queries) {
                if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) {
                  got++;
                  total += Number(gl.getQueryParameter(q, gl.QUERY_RESULT)) / 1e6;
                }
              }
            }
            for (const q of queries) gl.deleteQuery(q);
            paused = false;
            wake();
            return got ? total / got : -1;
          },
        };
      }

      teardown = () => {
        visibility.disconnect();
        resized.disconnect();
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("pointermove", onMove);
        root.removeEventListener("pointerleave", onLeave);
        window.removeEventListener("resize", onResize);
        window.removeEventListener(KILL_EVENT, onKill);
        window.removeEventListener("pk:era-toy", onToy);
        window.clearTimeout(killTimer);
        for (const s of slots) {
          s.props?.dispose();
          s.el.style.removeProperty("--w");
        }
        chromeState.setBuilds(null);
        if (options.perf) delete window.__pkEra;
        timer?.dispose();
        voxels.dispose();
        if (!gl.isContextLost()) {
          for (const p of [genericFull, genericSeep, ...slots.flatMap((s) => [s.full, s.seep])]) if (p) gl.deleteProgram(p.p);
          gl.deleteVertexArray(emptyVao);
        }
        canvas.style.removeProperty("visibility");
        env.props.style.removeProperty("visibility");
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
