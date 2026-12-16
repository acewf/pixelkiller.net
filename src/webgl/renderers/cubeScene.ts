/**
 * Hero renderer for the Signal theme: the career cube over the Datum floor.
 *
 * One fixed, transparent canvas over the page. Everything except the cells is
 * drawn as light added to the page (premultiplied, alpha 0) with one dark
 * footprint shadow; the cells themselves are opaque. Draw order: halo and
 * shaft, floor (grid, pool, torch, plan projection, shadow), the cells'
 * reflection, the cells, dust.
 *
 * Ported from the design-datum prototype (public/lab/design-datum), changed
 * to be transparent, to take its cells from career.ts and its timings from the
 * motion tokens, and to stop drawing when nothing moves.
 */
import { career } from "../../content/career";
import { bezier, dur, ease } from "../../motion/tokens";
import { createLoader, type LoadTask } from "../../motion/loader";
import { createLadder } from "../core/ladder";
import { createFrameSampler, createGpuTimer, type FrameSampler } from "../core/perf";
import { linkProgram, uniformLocations } from "../core/program";
import { createStage, sceneAttributes, type Stage } from "../core/stage";
import type { CellEvent, IntroPhase, NdcRect, QualityLevel, RendererOptions, SceneRenderer } from "../core/types";
import { EASING, GRAIN, GRID_LINE, SAFE_ZONE } from "../glsl/chunks";
import { FACE_TONE } from "../glsl/voxel";
import { createCameraRig, mat4, MOBILE_WIDTH, poseCamera, projectToNdc, rayFloor, rayThrough, type CameraState } from "../scene/camera";
import { cellColours, REST_TINT } from "../scene/cellColours";
import {
  buildCells,
  CELL_SCALE,
  cellCentre,
  DEAD_SCALE,
  PITCH,
  pickCell,
  Tween,
} from "../scene/cells";
import { fillOrder, introAt, LAYER_GAP } from "../scene/intro";
import { backAt, backWindow, FX, killAt, makeShards, SHARDS, shardCount, shardPose, SPEC_TOTAL, type KillFrame, type Shard } from "../scene/killFx";
import { backClock, clearBack, environmentDipped, setEnvironmentDipped } from "../../motion/kill";
import { createRng } from "../scene/random";
import { FLOOR, frameNow, handedAt, handoffSpan, heroScroll, MOBILE_DPR } from "../scene/handoff";
import { CLIP_GLSL, clipFeather, NARROW, NO_CLIP, scissorTo, slotPixels, slotRect, type SlotRect } from "../eras/camera";

const BOB = 0.09;
/** Seconds per bob cycle. */
const BOB_PERIOD = 9;
const DUST_COUNT = 420;
const DUST_COUNT_MOBILE = 150;
const DPR_CAP = 2;
/** Device-pixel-ratio cap per quality level, never above the device cap; below 900 px, scene/handoff `MOBILE_DPR`. */
const DPR_AT_QUALITY: Record<QualityLevel, number> = { 2: Infinity, 1: 1.25, 0: 1 };
/** Height of the fixed header (CSS px): dust is kept out from behind it. */
const HEADER_PX = 80;
/** Clearance (NDC) between the side-framed cube and the type before the stacked framing takes over. */
const FRAMING_MARGIN = 0.03;
/** The stacked framing may push the camera back this far (a multiple of its distance) to clear the type. */
const FIT_MAX = 1.45;
const FIT_STEP = 0.05;
/** The most the stacked cube may lift (CSS px) into the free space under the header, once backing off is not enough. */
const LIFT_PX = 70;
const LIFT_STEP_PX = 5;
const SEED = 20040611;
/** Contact's finale: its floor fades out this far round the cube (squared, cube units), before the type beside it. */
const FINALE_REACH = 7;
/** The last cell's landing kicks the picture down this far (CSS px); it settles over dur-3. */
const KICK_PX = 6;
const FLOATS_PER_INSTANCE = 12;
/** The kill's shards ride the cells' instanced draw: spare instances after the live cells. */
const SHARD_SLOTS = SHARDS.max;

const HEAD = "#version 300 es\nprecision highp float;\n";

/** The quality the session has settled at. The ladder only steps down, and stays down. */
let sessionQuality: QualityLevel = 2;

const BACKGROUND_VERTEX = `${HEAD}
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0; gl_Position = vec4(p, 0.0, 1.0); }`;

/** Halo behind the cube, a faint shaft from the upper left, grain: light only. */
const BACKGROUND_FRAGMENT = `${HEAD}
uniform vec2 uRes, uCube;
uniform float uTime, uHalo, uBeam, uScroll, uLight;
uniform vec3 uInk, uAcc;
uniform vec4 uSafe[4];
out vec4 o;
${EASING}${GRAIN}${SAFE_ZONE}${CLIP_GLSL}
void main(){
  // The halo and the shaft are gone by the hand-off (uScroll is its progress).
  float L = (1.0 - pkEaseInOut(uScroll)) * uLight;
  vec2 ndc = gl_FragCoord.xy / uRes * 2.0 - 1.0;
  float asp = uRes.x / uRes.y;
  vec2 d = (ndc - uCube) * vec2(asp, 1.0);
  vec3 col = uInk * exp(-dot(d, d) / 0.22) * uHalo * L;
  vec2 e = d - vec2(-0.1, 0.05);
  col += uAcc * exp(-dot(e, e) / 0.05) * uHalo * 0.22 * L;
  vec2 dir = normalize(vec2(-0.5, 1.0));
  float along = dot(d, dir), perp = dot(d, vec2(dir.y, -dir.x));
  col += uInk * exp(-perp * perp / (0.012 + max(along, 0.0) * 0.09)) * smoothstep(-0.1, 0.5, along) * uBeam * L;
  col *= 1.0 - 0.85 * pkSafeMask(ndc, uSafe);
  col *= 1.0 + (pkGrain(gl_FragCoord.xy, uTime) - 0.5) * 0.3;
  o = vec4(col * pkClip(gl_FragCoord.xy), 0.0);
}`;

const FLOOR_VERTEX = `${HEAD}
layout(location=0) in vec3 aPos;
uniform mat4 uVP;
out vec3 vW;
void main(){ vW = aPos; gl_Position = uVP * vec4(aPos, 1.0); }`;

/**
 * The datum floor. Light: a grid at cell pitch with a heavier line every three
 * cells, lit in a pool round the cube and under the cursor's torch, the accent
 * glow, and the 3x3 plan projection (each square filled by how much of its
 * column is solid). The footprint shadow is the only dark thing: alpha.
 * At Contact's finale all of it is drawn only round the cube (`uReach`).
 */
const FLOOR_FRAGMENT = `${HEAD}
in vec3 vW;
out vec4 o;
uniform vec3 uCam, uInk, uAcc, uAccPos;
uniform vec4 uCur, uHot, uRing;
uniform vec4 uSafe[4];
uniform vec2 uRes, uAccColumn;
uniform float uPitch, uBob, uScroll, uFog, uAccOn, uTime, uLight, uWipe, uReach;
uniform float uOcc[9];
${EASING}${GRAIN}${GRID_LINE}${SAFE_ZONE}${CLIP_GLSL}
float sdBox(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float column(vec2 ci, vec2 target){ return step(abs(ci.x - target.x), 0.1) * step(abs(ci.y - target.y), 0.1); }
void main(){
  // The floor, its shadow too, is gone by the hand-off: under it the era stage draws the same floor (one grid).
  float L = (1.0 - pkEaseInOut(uScroll)) * uLight;
  float vd = length(vW - uCam);
  vec2 p = vW.xz;
  float pool = exp(-dot(p, p) / 150.0) * L;
  vec2 tc = p - uCur.xy;
  float torch = exp(-dot(tc, tc) / 5.0) * uCur.z;
  float lit = pool + torch * 0.7;
  vec2 q = p / uPitch;
  float minor = pkGridLine(q) * exp(-vd * 0.035);
  float major = pkGridLine((q - 1.5) / 3.0 - 0.5) * exp(-vd * 0.012);
  float sd = sdBox(p, vec2(1.62));
  float shade = 1.0 - smoothstep(-0.6, 1.2 + (uBob + 0.1) * 2.2, sd);
  vec3 col = uInk * (0.06 * lit + minor * 0.17 * lit + major * 0.36 * lit) * (1.0 - 0.85 * shade);
  vec2 ac = p - uAccPos.xz;
  col += uAcc * exp(-dot(ac, ac) / 6.0) * 0.34 * uAccOn * L;
  col += uInk * (1.0 - smoothstep(0.0, 0.06, abs(sd - 0.5))) * 0.10 * lit;
  // The kill's shock ring: a thin line from the killed column, fading as it runs. Not dimmed by the scene light.
  float rr = length(p - uRing.xy);
  col += mix(uInk, uAcc, 0.5) * exp(-pow((rr - uRing.z) / 0.22, 2.0)) * uRing.w * 0.5 * step(0.001, uRing.w);
  col *= exp(-vd * uFog);

  // Plan projection: the footprint as 3x3 squares, filled by the solid share of each column.
  vec2 ci = floor(q + 1.5), f = fract(q + 1.5);
  float inside = step(0.0, ci.x) * step(ci.x, 2.0) * step(0.0, ci.y) * step(ci.y, 2.0);
  float occ = uOcc[int(clamp(ci.y, 0.0, 2.0)) * 3 + int(clamp(ci.x, 0.0, 2.0))];
  float m = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
  float sq = smoothstep(0.06, 0.09, m);
  float ol = sq * (1.0 - smoothstep(0.10, 0.13, m));
  vec3 plan = uInk * (sq * occ * 0.16 + ol * 0.26);
  plan += uAcc * column(ci, uAccColumn) * uAccOn * sq * (0.1 + 0.5 * occ);
  plan += uAcc * column(ci, uHot.xy) * uHot.z * (sq * 0.22 + ol * 0.9);
  col += plan * inside * L;

  float zone = pkSafeMask(gl_FragCoord.xy / uRes * 2.0 - 1.0, uSafe);
  col *= 1.0 - 0.8 * zone;
  col *= 1.0 + (pkGrain(gl_FragCoord.xy, uTime) - 0.5) * 0.3;
  // The intro wipes the floor outward from the footprint.
  float reveal = (1.0 - smoothstep(uWipe - 6.0, uWipe, max(sd, 0.0))) * exp(-dot(p, p) / uReach);
  o = vec4(col * reveal, shade * 0.55 * exp(-vd * uFog) * (1.0 - zone) * reveal * (1.0 - pkEaseInOut(uScroll))) * pkClip(gl_FragCoord.xy);
}`;

const CUBE_VERTEX = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec2 aUv;
layout(location=3) in vec4 iA;   // centre xyz, scale
layout(location=4) in vec4 iB;   // rgb, wire
layout(location=5) in vec4 iC;   // outline, emissive
uniform mat4 uVP;
uniform float uMirror, uFloor;
out vec3 vW, vN, vCol;
out vec2 vUv;
out vec4 vS;
out float vWire;
void main(){
  vec3 p = aPos * iA.w + iA.xyz, n = aNor;
  if (uMirror > 0.5) { p.y = 2.0 * uFloor - p.y; n.y = -n.y; }
  vW = p; vN = n; vUv = aUv; vCol = iB.rgb; vWire = iB.a; vS = iC;
  gl_Position = uVP * vec4(p, 1.0);
}`;

/**
 * The cells. Three tones by face, the era stage's voxels' (glsl/voxel `pkFaceTone`: top 0.92, left 0.63, right
 * 0.39), a height gradient and a seam darkening for ambient occlusion, a rim, and the accent cell as a point light
 * that tints its neighbours. Hollow cells are wire; a hovered cell gets an accent outline.
 */
const CUBE_FRAGMENT = `${HEAD}
in vec3 vW, vN, vCol;
in vec2 vUv;
in vec4 vS;
in float vWire;
out vec4 o;
uniform vec3 uCam, uGround, uInk, uAcc, uAccPos;
uniform vec4 uSafe[4];
uniform vec2 uRes;
uniform float uAccOn, uMirror, uFloor, uFogK, uFogStart, uCubeY, uAlpha, uLight;
${SAFE_ZONE}${FACE_TONE}
void main(){
  // The cells keep their light as the hero scrolls out: the era stage takes them over lit as they are (eras/fold.ts).
  float L = mix(0.55, 1.0, uLight);
  vec3 n = normalize(vN), V = normalize(uCam - vW);
  vec2 dd = min(vUv, 1.0 - vUv);
  float e = min(dd.x, dd.y);
  vec2 fw = fwidth(vUv);
  float ep = min(dd.x / fw.x, dd.y / fw.y);
  vec3 col;
  if (vWire > 0.5) {
    if (ep > 1.4) discard;
    col = mix(mix(uInk * 0.34, vCol, vS.w), uAcc, vS.x);
  } else {
    float tone = pkFaceTone(n), lam = (tone - 0.15) / 0.85;
    float ao = mix(0.72, 1.0, smoothstep(-1.7, 1.7, vW.y - uCubeY)) * (0.86 + 0.14 * smoothstep(0.0, 0.16, e));
    // The era's colour: a tint at rest, all of it when full (vS.w: hover, landing, the finale).
    vec3 base = mix(uInk * 0.93, vCol, max(vS.w, ${REST_TINT}));
    col = base * tone * ao * L;
    col += uInk * pow(1.0 - max(dot(n, V), 0.0), 3.0) * 0.16 * L;
    col += base * max(dot(n, vec3(0.0, -1.0, 0.0)), 0.0) * 0.10;
    vec3 toA = uAccPos - vW;
    float d2 = dot(toA, toA);
    col += uAcc * max(dot(n, normalize(toA)), 0.0) * 1.5 / (1.0 + d2 * 1.1) * uAccOn * (1.0 - vS.y);
    if (vS.y > 0.5) col = uAcc * (0.72 + 0.5 * lam) * (0.9 + 0.1 * L);
    col += uInk * (1.0 - smoothstep(1.0, 2.2, ep)) * 0.10 * step(0.5, n.y);
    float edge = 1.0 - smoothstep(1.2, 2.6, ep);
    // A 2 px edge in the era's colour.
    col = mix(col, vCol * (0.75 + 0.25 * lam) * L, edge * 0.9 * (1.0 - vS.y));
    col = mix(col, uInk, edge * vS.x);
  }
  col = mix(col, vec3(1.0), vS.z * 0.85); // the kill's flash
  float vd = length(uCam - vW);
  col = mix(col, uGround, 1.0 - exp(-max(vd - uFogStart, 0.0) * uFogK));
  float a = 1.0;
  if (uMirror > 0.5) {
    a = uAlpha * exp(-(uFloor - vW.y) * 0.55);
    a *= 1.0 - 0.8 * pkSafeMask(gl_FragCoord.xy / uRes * 2.0 - 1.0, uSafe);
  }
  o = vec4(col * a, a);
}`;

const DUST_VERTEX = `${HEAD}
layout(location=0) in vec4 aP;
uniform mat4 uVP;
uniform float uTime, uDpr, uH, uScroll, uHeader, uFade, uKick;
uniform vec3 uCam;
uniform vec4 uSafe[4];
out float vA;
${EASING}${SAFE_ZONE}
void main(){
  vec3 p = aP.xyz;
  p.y = mod(p.y + uTime * (0.05 + aP.w * 0.12) + 7.0, 14.0) - 7.0;
  p.x += sin(uTime * 0.21 + aP.w * 40.0) * 0.5;
  p.z += cos(uTime * 0.17 + aP.w * 31.0) * 0.5;
  // The kill's impulse: a push outward from the cube that dies away.
  vec2 out2 = p.xz / (length(p.xz) + 0.001);
  p.xz += out2 * uKick * (0.4 + aP.w) * 4.0 / (1.0 + 0.12 * length(p.xz));
  p.y += uKick * (aP.w - 0.3);
  vec4 clip = uVP * vec4(p, 1.0);
  gl_Position = clip;
  float d = length(uCam - p);
  gl_PointSize = uDpr * uH * (0.6 + aP.w * 1.6) * 0.0032 / d * 30.0;
  float cone = exp(-dot(p.xz, p.xz) / 40.0);
  float L = 1.0 - pkEaseInOut(uScroll);
  vA = (0.25 + 0.75 * cone) * (0.4 + 0.6 * aP.w) * exp(-max(d - 30.0, 0.0) * 0.05) * L;
  vec2 ndc = clip.xy / clip.w;
  vA *= uFade;
  vA *= 1.0 - 0.85 * pkSafeMask(ndc, uSafe);
  vA *= 1.0 - smoothstep(1.0 - uHeader, 1.0 - uHeader * 0.5, ndc.y); // nothing drifts behind the header
}`;

const DUST_FRAGMENT = `${HEAD}
in float vA;
out vec4 o;
uniform vec3 uInk;
${CLIP_GLSL}
void main(){
  float a = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5)) * vA * pkClip(gl_FragCoord.xy);
  o = vec4(uInk * a, 0.0);
}`;

const BACKGROUND_UNIFORMS = ["uRes", "uCube", "uTime", "uHalo", "uBeam", "uScroll", "uLight", "uInk", "uAcc", "uSafe", "uClip", "uClipF"] as const;
const FLOOR_UNIFORMS = [
  "uVP", "uCam", "uInk", "uAcc", "uAccPos", "uCur", "uSafe", "uHot", "uRes", "uAccColumn", "uPitch", "uBob",
  "uScroll", "uFog", "uAccOn", "uTime", "uLight", "uWipe", "uOcc", "uRing", "uReach", "uClip", "uClipF",
] as const;
const CUBE_UNIFORMS = [
  "uVP", "uMirror", "uFloor", "uCam", "uGround", "uInk", "uAcc", "uAccPos", "uSafe", "uRes", "uAccOn", "uFogK",
  "uFogStart", "uCubeY", "uAlpha", "uLight",
] as const;
const DUST_UNIFORMS = ["uVP", "uTime", "uDpr", "uH", "uScroll", "uHeader", "uFade", "uKick", "uCam", "uSafe", "uInk", "uClip", "uClipF"] as const;

/** Off-screen rect: nothing is dimmed. */
const MAX_ZONES = 4;

/** 36 vertices: position, normal, uv. */
function cubeGeometry(): Float32Array {
  const faces = [
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    [[-1, 0, 0], [0, 1, 0], [0, 0, -1]],
    [[0, 1, 0], [0, 0, 1], [1, 0, 0]],
    [[0, -1, 0], [0, 0, 1], [-1, 0, 0]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ];
  const corners = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]];
  const out: number[] = [];
  for (const [n, u, v] of faces) {
    for (const [a, b] of corners) {
      const s = a - 0.5;
      const t = b - 0.5;
      out.push(n[0] * 0.5 + u[0] * s + v[0] * t, n[1] * 0.5 + u[1] * s + v[1] * t, n[2] * 0.5 + u[2] * s + v[2] * t);
      out.push(n[0], n[1], n[2], a, b);
    }
  }
  return new Float32Array(out);
}

function dustField(): Float32Array {
  const rng = createRng(SEED);
  const out = new Float32Array(DUST_COUNT * 4);
  for (let i = 0; i < DUST_COUNT; i++) {
    const r = 1.5 + rng() * 13;
    const a = rng() * Math.PI * 2;
    out.set([Math.cos(a) * r, rng() * 14 - 7, Math.sin(a) * r, rng()], i * 4);
  }
  return out;
}

export function createCubeSceneRenderer(): SceneRenderer {
  let stage: Stage | null = null;
  const programs: WebGLProgram[] = [];
  const buffers: WebGLBuffer[] = [];
  const arrays: WebGLVertexArrayObject[] = [];
  const abort = new AbortController();

  const cells = buildCells(career);
  const live = cells.filter((c) => !c.reserved);
  const accent = cells.find((c) => c.accent && !c.reserved) ?? null;
  const tweens = cells.map(() => new Tween());
  const rig = createCameraRig();
  const centres = cells.map((c) => cellCentre(c, 0, 0));

  /** Solid share of each footprint column, index `z * 3 + x`. */
  const columnFill = new Float32Array(9);
  for (const c of cells) if (c.solid) columnFill[c.z * 3 + c.x] += 1 / 3;
  /** A dead cell no longer fills its column: its floor square dims by a third. */
  const refill = () => {
    columnFill.fill(0);
    for (const c of cells) if (c.solid && !killed.has(c.index)) columnFill[c.z * 3 + c.x] += 1 / 3;
  };

  let scroll = 0;
  /** The hero's height (px), and its progress as the last frame drew it: the scroll eased (scene/handoff), as the fold reads it. */
  let heroH = 0;
  let heroP = 0;
  let safe: readonly NdcRect[] = [];
  const safeFlat = new Float32Array(MAX_ZONES * 4);
  /** No zone at all (3 is off the screen): in the hero's slot the type stands clear below it, and the slot's clip holds. */
  const noZones = new Float32Array(MAX_ZONES * 4).fill(3);
  let framing: readonly NdcRect[] = [];
  let framingVersion = 0;
  const ladder = createLadder();
  /** The page's scroll position at this frame, and at the last one the ladder saw. */
  let pageY = 0;
  let ladderY = 0;
  let timer: ReturnType<typeof createGpuTimer> = null;
  let paused = false;
  let pickable = true;
  let dragging = false;
  let pointer = { x: 0, y: 0, active: false };
  let external: number | null = null;
  const killed = new Set<number>();
  let hovered: number | null = null;
  let quality: QualityLevel = sessionQuality;
  let pinned = false;
  let lastTime = 0;
  const torch = { x: 0, z: 0, k: 0 };
  let still = false;
  let camera: CameraState | null = null;
  let onCell: RendererOptions["onCell"];
  let frames = 0;
  let sampler: FrameSampler | null = null;

  // The environment's response to a kill and to Back (scene/killFx.ts). Times are performance.now() milliseconds.
  const shards: Shard[] = makeShards(SHARD_SLOTS, createRng(SEED + 7));
  let kfx: { start: number; total: number; cell: number } | null = null;
  let relight: { backStart: number; total: number } | null = null;
  /** A kill ran in this mount and is waiting for Back: do not relight on our own. */
  let holding = false;
  let lastKillAt = 0;
  /** Test hook: holds a kill (or a Back) at this many ms into it, to take a still of any moment. */
  let pinFx: number | null = null;
  /** What the last frame drew, for the test hook. */
  const lastFx = { t: null as number | null, flash: 0, ring: 0, radius: 0, light: 1, push: 0, kick: 0, shards: 0 };

  // Intro: the loader fills the plan, then the schedule runs from L (see scene/intro.ts).
  const loader = createLoader(cells.length);
  const rank = new Map(fillOrder(accent?.index).map((cell, order) => [cell, order]));
  const colours = cellColours();
  let intro: RendererOptions["intro"];
  let playIntro = false;
  let introPhase: IntroPhase = "done";
  let reportedFill = -1;
  const loadTask = (task: LoadTask) => () => loader.complete(task);

  // Framing: side by side, or stacked above the type; chosen once per size and cached.
  let framingKey = "";
  let framingChoice = { stacked: false, fit: 1, lift: 0 };
  /** Contact's finale (#28): where the cube stands, in NDC, while it is on screen; null elsewhere. */
  let finale: NdcRect | null = null;
  /** The canvas mounted, for its fixed/in-page mark (`data-finale`). */
  let host: HTMLCanvasElement | null = null;

  /** The camera seen through a move of the picture: scaled by `s` about the centre of the viewport, then moved by (x, y) (NDC). */
  const moved = (cam: CameraState, s: number, x: number, y: number): CameraState => {
    const vp = mat4.mul(new Float32Array([s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1, 0, x, y, 0, 1]), cam.vp);
    return { ...cam, vp, ivp: mat4.invert(vp) };
  };

  const info = (index: number): CellEvent["cell"] => {
    const { cell, slug, title } = cells[index];
    return { index, cell, slug, title };
  };

  const fillZones = () => {
    safeFlat.fill(3);
    safe.slice(0, MAX_ZONES).forEach((r, i) => safeFlat.set([r.x0, r.y0, r.x1, r.y1], i * 4));
  };

  /** The cube's footprint on screen at rest, in NDC. */
  const restBounds = (cam: CameraState) => {
    const half = PITCH + 0.5;
    let x0 = 1, x1 = -1, y0 = 1, y1 = -1;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const [x, y] = projectToNdc(cam, [sx * half, sy * half, sz * half]);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return { x0, x1, y0, y1 };
  };
  const clearOfType = (cam: CameraState, zones: readonly NdcRect[] = framing): boolean => {
    const b = restBounds(cam);
    return !zones.some(
      (r) => b.x0 - FRAMING_MARGIN < r.x1 && b.x1 + FRAMING_MARGIN > r.x0 && b.y0 - FRAMING_MARGIN < r.y1 && b.y1 + FRAMING_MARGIN > r.y0,
    );
  };

  /**
   * Side by side (the cube over the era stage's plan, right of the type) unless the
   * cube would touch the type even backed off, or the viewport is narrow (as the era
   * stage's is): then the cube sits centred above it. Each framing backs off (up to
   * FIT_MAX) before giving up; the stacked one may also lift. Asked every frame,
   * answered from a cache.
   */
  const chooseFraming = (aspect: number, cssWidth: number) => {
    const key = `${aspect.toFixed(4)}|${cssWidth}|${framingVersion}`;
    if (key === framingKey) return framingChoice;
    const cssHeight = cssWidth / aspect;
    const pose = (stacked: boolean, fit = 1, lift = 0) => poseCamera({ aspect, cssWidth, scroll: 0, stacked, fit, lift });
    let stacked = cssWidth < NARROW;
    let fit = 1;
    let lift = 0;
    if (!stacked && framing.length) {
      while (fit < FIT_MAX + 1e-6 && !clearOfType(pose(false, fit))) fit += FIT_STEP;
      stacked = fit > FIT_MAX + 1e-6;
      if (stacked) fit = 1;
    }
    if (stacked && framing.length) {
      // The stacked cube must clear the type below and the header above (the nav's hit boxes). Search the
      // smallest back-off first (never a bigger cube), and for each the smallest lift, in LIFT_STEP_PX steps.
      const header: NdcRect = { x0: -1, x1: 1, y0: 1 - (2 * HEADER_PX) / cssHeight, y1: 1 };
      const clear = (cam: CameraState) => clearOfType(cam, [...framing, header]);
      let found = false;
      for (let f = 1; f < FIT_MAX + 1e-6 && !found; f += FIT_STEP) {
        for (let px = 0; px <= LIFT_PX && !found; px += LIFT_STEP_PX) {
          const l = (2 * px) / cssHeight;
          if (clear(pose(true, f, l))) {
            fit = f;
            lift = l;
            found = true;
          }
        }
      }
      if (!found) fit = FIT_MAX;
    }
    framingKey = key;
    framingChoice = { stacked, fit, lift };
    return framingChoice;
  };

  /**
   * Below 900 px the hero's slot (`[data-slot="hero"]`), which the cube stands in and scrolls with, in the canvas's own
   * coordinates; read every frame. There the canvas is the hero's box (scene.css), part of the page, so the browser
   * scrolls the cube with the text and no frame trails it; a fixed canvas (Contact's finale, or a wider window) is the
   * screen, at 0.
   */
  let heroSlot: HTMLElement | null | undefined;
  const slotInCanvas = (canvas: HTMLCanvasElement, cssHeight: number): SlotRect | null => {
    heroSlot ??= document.querySelector<HTMLElement>("#top [data-slot='hero']");
    const box = heroSlot?.getBoundingClientRect();
    if (!box || box.width <= 0 || box.height <= 0) return null;
    const at = canvas.getBoundingClientRect();
    return slotRect({ left: box.left - at.left, top: box.top - at.top, width: box.width, height: box.height }, "cube", cssHeight);
  };


  /** The era stage is up: from the hand-off it draws the cube, and this canvas lets go of it. */
  let eraStage: HTMLElement | null = null;
  const handed = () => (eraStage ??= document.querySelector<HTMLElement>("canvas.pk-era-stage"))?.dataset.stage === "on";
  // Parked once the scroll and the progress drawn are both past the hand-off (so a scroll back up wakes it at once, and
  // it draws until the eased progress has handed the cube over), or past the hero.
  /** The canvas's width (css px) as the last frame drew it: the hand-off is later on phones (scene/handoff `handoffSpan`). */
  let cssW = typeof window === "undefined" ? 1440 : window.innerWidth;
  const parked = () => paused || (!finale && ((scroll >= 1 && heroP >= handoffSpan(cssW)[0]) || (handedAt(Math.min(scroll, heroP), cssW) && handed())));
  const wake = () => stage?.invalidate();

  return {
    async mount(canvas, options) {
      host = canvas;
      // A remount (a context restored) starts with no finale: never with the last renderer's mark on the canvas.
      canvas.removeAttribute("data-finale");
      const { palette } = options;
      onCell = options.onCell;
      intro = options.intro;
      playIntro = Boolean(intro?.play);
      if (playIntro) {
        introPhase = "load";
        void Promise.resolve(intro!.fonts).then(loadTask("fonts"), loadTask("fonts"));
      }
      if (options.quality !== undefined) {
        quality = options.quality;
        pinned = true;
      }
      const created = createStage(canvas, { attributes: sceneAttributes(), maxDpr: DPR_CAP });
      if (!created) return false;
      stage = created;
      const { gl } = created;

      const [bgProgram, floorProgram, cubeProgram, dustProgram] = await Promise.all([
        linkProgram(gl, BACKGROUND_VERTEX, BACKGROUND_FRAGMENT, "cube background", abort.signal),
        linkProgram(gl, FLOOR_VERTEX, FLOOR_FRAGMENT, "cube floor", abort.signal),
        linkProgram(gl, CUBE_VERTEX, CUBE_FRAGMENT, "cube cells", abort.signal),
        linkProgram(gl, DUST_VERTEX, DUST_FRAGMENT, "cube dust", abort.signal),
      ]);
      const linked = [bgProgram, floorProgram, cubeProgram, dustProgram];
      if (linked.some((p) => !p) || abort.signal.aborted) {
        if (!created.contextLost) for (const p of linked) if (p) gl.deleteProgram(p);
        return false;
      }
      programs.push(bgProgram!, floorProgram!, cubeProgram!, dustProgram!);
      const bg = { p: bgProgram!, u: uniformLocations(gl, bgProgram!, BACKGROUND_UNIFORMS) };
      const fl = { p: floorProgram!, u: uniformLocations(gl, floorProgram!, FLOOR_UNIFORMS) };
      const cb = { p: cubeProgram!, u: uniformLocations(gl, cubeProgram!, CUBE_UNIFORMS) };
      const du = { p: dustProgram!, u: uniformLocations(gl, dustProgram!, DUST_UNIFORMS) };

      // Cells: one cube mesh, instanced. Per instance: centre and scale, colour and wire flag, outline and emissive.
      const cubeVao = gl.createVertexArray();
      const instances = new Float32Array((live.length + SHARD_SLOTS) * FLOATS_PER_INSTANCE);
      const instanceBuffer = gl.createBuffer();
      const meshBuffer = gl.createBuffer();
      gl.bindVertexArray(cubeVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, meshBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, cubeGeometry(), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
      gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, instances.byteLength, gl.DYNAMIC_DRAW);
      for (let i = 0; i < 3; i++) {
        gl.enableVertexAttribArray(3 + i);
        gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, 48, i * 16);
        gl.vertexAttribDivisor(3 + i, 1);
      }

      // Floor: one big quad.
      const BIG = 300;
      const floorVao = gl.createVertexArray();
      const floorBuffer = gl.createBuffer();
      gl.bindVertexArray(floorVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, floorBuffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-BIG, FLOOR, -BIG, BIG, FLOOR, -BIG, BIG, FLOOR, BIG, -BIG, FLOOR, -BIG, BIG, FLOOR, BIG, -BIG, FLOOR, BIG]),
        gl.STATIC_DRAW,
      );
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

      const dustVao = gl.createVertexArray();
      const dustBuffer = gl.createBuffer();
      gl.bindVertexArray(dustVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, dustBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, dustField(), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);

      const emptyVao = gl.createVertexArray();
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      buffers.push(meshBuffer!, instanceBuffer!, floorBuffer!, dustBuffer!);
      arrays.push(cubeVao, floorVao, dustVao, emptyVao);

      timer = createGpuTimer(gl);
      sampler = options.perf ? createFrameSampler() : null;
      if (options.perf) {
        (window as unknown as { __pkScene?: unknown }).__pkScene = {
          get frames() {
            return frames;
          },
          get quality() {
            return quality;
          },
          get intro() {
            return introPhase;
          },
          /** The dead cells' indices. */
          killed() {
            return [...killed];
          },
          /** The cube's bounding box on screen, as fractions of the viewport (0..1, y down; across, of the canvas, as wide). */
          bounds() {
            if (!camera) return null;
            const half = PITCH + 0.5;
            const bob = centres[13][1];
            let x0 = 1, x1 = -1, y0 = 1, y1 = -1;
            for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
              const [x, y] = projectToNdc(camera, [sx * half, bob + sy * half, sz * half]);
              x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
            }
            // Down the screen, not the canvas: below 900 px the canvas is the hero's box, which scrolls.
            const at = canvas.getBoundingClientRect();
            const down = (f: number) => (at.top + f * at.height) / window.innerHeight;
            return { left: (x0 + 1) / 2, right: (x1 + 1) / 2, top: down((1 - y1) / 2), bottom: down((1 - y0) / 2) };
          },
          /** The kill's environment as the last frame drew it; `t` is ms since the kill, null when none is playing. */
          fx() {
            return { ...lastFx, dipped: environmentDipped() };
          },
          /** Holds the kill, or Back, at `ms` into it (null lets it run). For stills. */
          pin(ms: number | null) {
            pinFx = ms;
            wake();
          },
          /** Centre of a cell on screen, in fractions of the viewport (y down). */
          cell(index: number) {
            if (!camera) return null;
            const [x, y] = projectToNdc(camera, centres[index]);
            return { x: (x + 1) / 2, y: (1 - y) / 2 };
          },
        };
      }

      const [gr, gg, gb] = palette.ground;
      fillZones();
      const ink = palette.ink;
      const acc = palette.accent;
      const inkBase = ink.map((c) => c * 0.93) as [number, number, number];
      /** A cell with no era: its colour is the wire's, so the era's mix leaves it as it was. */
      const wireInk = ink.map((c) => c * 0.34) as [number, number, number];
      const dustVertices = (mobile: boolean) =>
        Math.round((mobile ? DUST_COUNT_MOBILE : DUST_COUNT) * (quality === 2 ? 1 : quality === 1 ? 0.5 : 0));

      created.start((frame) => {
        const drawStart = performance.now();
        sampler?.begin(quality);
        frames++;
        still = frame.still;
        heroP = !still && heroH > 0 ? Math.min(1, heroScroll((pageY = window.scrollY), frameNow(), frames > 1 ? window.innerHeight : 0) / heroH) : scroll;
        const { width, height, dpr } = frame;
        const cssWidth = width / dpr;
        const mobile = cssWidth < MOBILE_WIDTH;
        cssW = cssWidth;
        const handoff = handoffSpan(cssWidth)[0];

        const gap = frame.time - lastTime;
        const dt = Math.min(0.05, Math.max(0, gap));
        lastTime = frame.time;

        // Below 900 px, the phone's own resolution (scene/handoff `MOBILE_DPR`); the slot's scissor bounds the fill.
        const narrow = cssWidth < NARROW;
        created.setMaxDpr(narrow ? MOBILE_DPR[quality] : Math.min(DPR_CAP, DPR_AT_QUALITY[quality]));

        // The intro: reduced motion and a page opened below the hero show the final frame at once.
        if (playIntro && (still || scroll >= handoff)) {
          playIntro = false;
          loader.skip();
        }
        if (playIntro && !loader.begun) {
          loader.begin(frame.time, (intro?.waited?.() ?? 0) / 1000);
          loader.complete("compile"); // the programs linked before the first frame could run
        }
        const load = playIntro ? loader.step(frame.time) : null;
        const iv = introAt(!playIntro ? Infinity : load?.loadedAt == null ? null : frame.time - load.loadedAt);
        if (playIntro && iv.phase === "done") playIntro = false;
        if (iv.phase !== introPhase || (load && load.filled !== reportedFill)) {
          introPhase = iv.phase;
          reportedFill = load?.filled ?? cells.length;
          const at = camera ? projectToNdc(camera, [0, 0, 0]) : null;
          intro?.onChange?.({ phase: introPhase, filled: reportedFill, total: cells.length, at: at ? [(at[0] + 1) / 2, (1 - at[1]) / 2] : undefined });
        }
        const introRunning = iv.phase !== "done";

        // The kill's response, and Back's return. Reduced motion and a parked scene show the settled scene.
        const nowMs = performance.now();
        if (still || parked()) {
          kfx = null;
          relight = null;
          holding = false;
          if (environmentDipped()) setEnvironmentDipped(false);
        }
        if (!kfx && !relight && environmentDipped()) {
          const clock = backClock();
          if (!holding || (clock && clock.at >= lastKillAt)) {
            // Back is playing (or the scene mounted into a dipped session): the light returns on Back's schedule, or from now if that has passed.
            const total = clock?.total ?? SPEC_TOTAL;
            const from = backWindow(total).from;
            relight = { backStart: Math.max(clock ? clock.at + from : nowMs, nowMs) - from, total };
            holding = false;
          }
        }
        let kf: KillFrame | null = null;
        let envLight = 1;
        let envPush = 0;
        if (kfx) {
          kf = killAt((pinFx !== null ? pinFx : nowMs - kfx.start), kfx.total);
          envLight = kf.light;
          envPush = kf.push;
        } else if (relight) {
          const b = backAt(pinFx !== null ? pinFx : nowMs - relight.backStart, relight.total);
          envLight = b.light;
          envPush = b.push;
          if (b.done) {
            relight = null;
            setEnvironmentDipped(false);
            clearBack();
            envLight = 1;
            envPush = 0;
          }
        } else if (environmentDipped()) {
          envLight = FX.lightMin;
          envPush = 1;
        }

        rig.step(dt, still);
        rig.setIntro(iv.tilt);
        // The hand-off's progress: the light lets go, and the cube comes to rest in the era stage's camera.
        const effectiveScroll = still || finale ? 0 : Math.min(1, heroP / handoff);
        const rest = 1 - effectiveScroll;
        const slot = narrow && !finale ? slotInCanvas(canvas, height / dpr) : null;
        const zones = slot ? noZones : safeFlat;
        /** What this frame draws is kept to the slot's box: scissored, its light and floor faded in from its edge. */
        const clip: readonly [number, number, number, number] = slot ? slotPixels(slot, dpr, height) : NO_CLIP;
        const feather = slot ? clipFeather(slot, dpr) : 1;
        let cam: CameraState;
        if (finale) {
          // The cube at rest, side-framed, its picture scaled and moved into Contact's box.
          cam = rig.update(width / height, cssWidth, 0, false);
          const b = restBounds(poseCamera({ aspect: width / height, cssWidth, scroll: 0, stacked: false }));
          const s = Math.min((finale.x1 - finale.x0) / (b.x1 - b.x0), (finale.y1 - finale.y0) / (b.y1 - b.y0));
          cam = moved(cam, s, (finale.x0 + finale.x1 - s * (b.x0 + b.x1)) / 2, (finale.y0 + finale.y1 - s * (b.y0 + b.y1)) / 2);
        } else if (slot) {
          // In the hero's slot: framed by it, moving with it; the kill's push backs the camera off as it does side by side.
          cam = rig.update(width / height, cssWidth, effectiveScroll, true, 1 - FX.pushAmount * envPush, 0, slot);
          const since = load?.loadedAt != null ? (frame.time - load.loadedAt) / (dur[3] / 1000) : 1;
          if (since < 1) cam = moved(cam, 1, 0, (-2 * KICK_PX * (1 - since) ** 3) / (height / dpr));
        } else {
          const framed = chooseFraming(width / height, cssWidth);
          cam = rig.update(width / height, cssWidth, effectiveScroll, framed.stacked, framed.fit * (1 - FX.pushAmount * envPush), framed.lift);
          // The last cell's landing: a kick down that settles.
          const since = load?.loadedAt != null ? (frame.time - load.loadedAt) / (dur[3] / 1000) : 1;
          if (since < 1) cam = moved(cam, 1, 0, (-2 * KICK_PX * (1 - since) ** 3) / (height / dpr));
        }
        camera = cam;
        const bob = still ? 0 : Math.sin((frame.time / BOB_PERIOD) * Math.PI * 2) * BOB * rest;
        const time = quality === 0 ? 0 : frame.shaderTime;

        // Pick against last frame's centres, then move the cells.
        let under: number | null = null;
        const ray = pointer.active ? rayThrough(cam, pointer.x, pointer.y) : null;
        if (ray && pickable && !dragging && !finale && effectiveScroll < 1 && iv.hover) under = pickCell(cells, centres, ray);
        if (!dragging) {
          const next = iv.hover && !finale ? (under ?? external) : null;
          if (next !== hovered) {
            if (hovered !== null) onCell?.({ kind: "leave", cell: info(hovered) });
            hovered = next;
            if (hovered !== null) onCell?.({ kind: "enter", cell: info(hovered) });
          }
        }

        let n = 0;
        const put = (centre: readonly number[], scale: number, colour: readonly number[], wire: number, outline: number, emissive: number, flash = 0, full = 0) => {
          instances.set([centre[0], centre[1], centre[2], scale, colour[0], colour[1], colour[2], wire, outline, emissive, flash, full], n * FLOATS_PER_INSTANCE);
          n++;
        };
        for (const c of cells) {
          const tween = tweens[c.index];
          const isHot = c.index === hovered;
          let pop: number;
          if (still) {
            tween.snap(0);
            pop = 0;
          } else {
            tween.setTarget(isHot ? 1 : 0, frame.time);
            pop = tween.step(frame.time) * rest;
          }
          const centre = cellCentre(c, bob, pop);
          centre[1] += (c.y - 1) * LAYER_GAP * (1 - iv.settle[c.y]);
          centres[c.index] = centre;
          if (c.reserved) continue;
          // While loading, a cell pops in over dur-1 when its turn comes, with a flash of outline, in its era's full
          // colour, which settles to the index's tint over dur-3. The last (the orange) lands white.
          const order = rank.get(c.index) ?? 0;
          const landed = load ? order < load.filled : true;
          const since = load && landed ? frame.time - load.times[order] : Infinity;
          const born = load ? (landed ? bezier(ease.out, Math.min(1, since / (dur[1] / 1000))) : 0) : 1;
          const flash = load && born < 1 ? 1 - born : 0;
          const lit = 1 - bezier(ease.out, Math.min(1, since / (dur[3] / 1000)));
          const full = finale ? 1 : still ? (isHot ? 1 : 0) : Math.max(lit, Math.min(1, Math.max(0, pop)));
          const outline = still ? (isHot ? 1 : 0) : Math.max(Math.min(1, Math.max(0, pop)), flash, c.accent ? iv.flash : 0);
          const fresh = kf !== null && kfx!.cell === c.index;
          // The cell being killed flashes white, goes wire as the flash ends, and shrinks over 180 ms.
          const dead = killed.has(c.index) && !(fresh && !kf!.wire);
          const shrunk = fresh ? 1 - (1 - DEAD_SCALE) * kf!.shrink : dead ? DEAD_SCALE : 1;
          const scale = (c.solid ? CELL_SCALE * shrunk : 1) * born;
          const white = c.accent && flash > 0 ? 1 : fresh ? kf!.flash : 0;
          put(centre, scale, colours[c.index] ?? wireInk, c.solid && !dead ? 0 : 1, outline, c.solid && !dead && c.accent && (load ? landed : iv.ignite > 0) ? 1 : 0, white, full);
        }
        // Debris: shards of the dead cell in the cells' own instanced draw, after the live cells. Q0 throws none, Q1 half.
        const shardsDrawn = kf && kf.debris >= 0 ? shardCount(quality) : 0;
        for (let i = 0; i < shardsDrawn; i++) {
          const pose = shardPose(shards[i], kf!.debris);
          const from = centres[kfx!.cell];
          put([from[0] + pose.offset[0], from[1] + pose.offset[1], from[2] + pose.offset[2]], pose.scale, colours[kfx!.cell] ?? inkBase, shards[i].wire ? 1 : 0, 0, 0);
        }
        const killedCell = kfx ? cells[kfx.cell] : null;
        const ringOn = kf !== null && kf.ring > 0;
        const kick = kf && quality > 0 ? kf.kick : 0;
        lastFx.t = kfx ? (pinFx !== null ? pinFx : nowMs - kfx.start) : null;
        lastFx.flash = kf?.flash ?? 0;
        lastFx.ring = ringOn ? kf!.ring : 0;
        lastFx.radius = kf?.ringRadius ?? 0;
        lastFx.light = envLight;
        lastFx.push = envPush;
        lastFx.kick = kick;
        lastFx.shards = shardsDrawn;
        if (kf?.done) {
          // Everything has played: the scene holds the dipped state until Back.
          kfx = null;
          holding = true;
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, instances);

        // The torch: where the pointer's ray meets the floor.
        let torchTarget = 0;
        if (ray && quality > 0 && !still && !finale) {
          const hit = rayFloor(ray, FLOOR);
          if (hit) {
            torch.x = hit[0];
            torch.z = hit[1];
            torchTarget = 1;
          }
        }
        torch.k += (torchTarget - torch.k) * (1 - Math.exp(-dt / (dur[3] / 3000)));

        const accentCentre = accent ? centres[accent.index] : [0, 0, 0];
        const accentOn = accent ? iv.ignite : 0;
        // At the finale a dead orange cell throws no light, on the cells or on the floor.
        const accOn = finale ? (accent && killed.has(accent.index) ? 0 : 1) : accentOn;
        const hot = hovered !== null ? cells[hovered] : null;
        const hotAmount = hot ? (still ? 1 : Math.min(1, tweens[hot.index].value)) : 0;
        const cubeNdc = projectToNdc(cam, [0, bob, 0]);

        timer?.begin();
        gl.viewport(0, 0, width, height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        if (slot) {
          gl.enable(gl.SCISSOR_TEST);
          scissorTo(gl, clip);
        }
        gl.disable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        // The finale stands on the hero's ground too, its halo and its floor drawn only round it (no shaft), at full light.
        const envAt = finale ? 1 : iv.light * envLight;
        {
          gl.useProgram(bg.p);
          gl.uniform2f(bg.u.uRes, width, height);
          gl.uniform2f(bg.u.uCube, cubeNdc[0], cubeNdc[1]);
          gl.uniform1f(bg.u.uTime, time);
          gl.uniform1f(bg.u.uHalo, 0.05);
          gl.uniform1f(bg.u.uBeam, finale ? 0 : 0.045);
          gl.uniform1f(bg.u.uScroll, effectiveScroll);
          gl.uniform1f(bg.u.uLight, envAt);
          gl.uniform3fv(bg.u.uInk, ink);
          gl.uniform3fv(bg.u.uAcc, acc);
          gl.uniform4fv(bg.u.uSafe, zones);
          gl.uniform4f(bg.u.uClip, ...clip);
          gl.uniform1f(bg.u.uClipF, feather);
          gl.bindVertexArray(emptyVao);
          gl.drawArrays(gl.TRIANGLES, 0, 3);

          gl.useProgram(fl.p);
          gl.uniformMatrix4fv(fl.u.uVP, false, cam.vp);
          gl.uniform3fv(fl.u.uCam, cam.eye);
          gl.uniform3fv(fl.u.uInk, ink);
          gl.uniform3fv(fl.u.uAcc, acc);
          gl.uniform3f(fl.u.uAccPos, accentCentre[0], accentCentre[1], accentCentre[2]);
          gl.uniform4f(fl.u.uCur, torch.x, torch.z, torch.k, 0);
          gl.uniform4fv(fl.u.uSafe, zones);
          gl.uniform4f(fl.u.uHot, hot ? hot.x : -9, hot ? hot.z : -9, hotAmount, 0);
          gl.uniform2f(fl.u.uRes, width, height);
          gl.uniform2f(fl.u.uAccColumn, accent ? accent.x : -9, accent ? accent.z : -9);
          gl.uniform1f(fl.u.uPitch, PITCH);
          gl.uniform1f(fl.u.uBob, bob);
          gl.uniform1f(fl.u.uScroll, effectiveScroll);
          gl.uniform1f(fl.u.uFog, 0.012 + effectiveScroll * 0.02);
          gl.uniform1f(fl.u.uAccOn, accOn);
          gl.uniform1f(fl.u.uTime, time);
          gl.uniform1f(fl.u.uLight, envAt);
          gl.uniform1f(fl.u.uWipe, iv.wipe);
          gl.uniform1f(fl.u.uReach, finale ? FINALE_REACH : 1e9);
          gl.uniform4f(fl.u.uClip, ...clip);
          gl.uniform1f(fl.u.uClipF, feather);
          gl.uniform1fv(fl.u.uOcc, columnFill);
          gl.uniform4f(
            fl.u.uRing,
            killedCell ? (killedCell.x - 1) * PITCH : 0,
            killedCell ? (killedCell.z - 1) * PITCH : 0,
            lastFx.radius,
            lastFx.ring,
          );
          gl.bindVertexArray(floorVao);
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        }

        gl.useProgram(cb.p);
        gl.uniformMatrix4fv(cb.u.uVP, false, cam.vp);
        gl.uniform1f(cb.u.uFloor, FLOOR);
        gl.uniform3fv(cb.u.uCam, cam.eye);
        gl.uniform3f(cb.u.uGround, gr, gg, gb);
        gl.uniform3fv(cb.u.uInk, ink);
        gl.uniform3fv(cb.u.uAcc, acc);
        gl.uniform3f(cb.u.uAccPos, accentCentre[0], accentCentre[1], accentCentre[2]);
        gl.uniform4fv(cb.u.uSafe, zones);
        gl.uniform2f(cb.u.uRes, width, height);
        gl.uniform1f(cb.u.uAccOn, accOn);
        gl.uniform1f(cb.u.uFogK, 0.06);
        gl.uniform1f(cb.u.uFogStart, cam.distance + 1);
        gl.uniform1f(cb.u.uCubeY, bob);
        gl.uniform1f(cb.u.uLight, envAt);
        gl.bindVertexArray(cubeVao);
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(true);
        // From the hand-off the era stage draws the cells (eras/fold.ts): none here, and every light here is out.
        const gone = !still && !finale && effectiveScroll >= 1 && handed();
        if (quality === 2 && iv.fade > 0 && rest > 0 && !finale) {
          gl.uniform1f(cb.u.uMirror, 1);
          gl.uniform1f(cb.u.uAlpha, 0.2 * iv.fade * rest);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, live.length);
          gl.clear(gl.DEPTH_BUFFER_BIT);
        }
        gl.uniform1f(cb.u.uMirror, 0);
        gl.uniform1f(cb.u.uAlpha, 1);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, gone ? 0 : live.length + shardsDrawn);

        const dust = iv.fade > 0 && !finale ? dustVertices(mobile) : 0;
        if (dust > 0) {
          gl.depthMask(false);
          gl.useProgram(du.p);
          gl.uniformMatrix4fv(du.u.uVP, false, cam.vp);
          gl.uniform1f(du.u.uTime, still ? 0 : frame.shaderTime);
          gl.uniform1f(du.u.uDpr, dpr);
          gl.uniform1f(du.u.uH, height / dpr);
          gl.uniform1f(du.u.uScroll, effectiveScroll);
          gl.uniform1f(du.u.uHeader, (2 * HEADER_PX) / (height / dpr));
          gl.uniform1f(du.u.uFade, iv.fade);
          gl.uniform1f(du.u.uKick, kick);
          gl.uniform3fv(du.u.uCam, cam.eye);
          gl.uniform4fv(du.u.uSafe, zones);
          gl.uniform3fv(du.u.uInk, ink);
          gl.uniform4f(du.u.uClip, ...clip);
          gl.uniform1f(du.u.uClipF, feather);
          gl.bindVertexArray(dustVao);
          gl.drawArrays(gl.POINTS, 0, dust);
          gl.depthMask(true);
        }
        gl.disable(gl.SCISSOR_TEST);
        gl.bindVertexArray(null);
        timer?.end();
        const gpuDone = timer?.drain() ?? { latest: null, all: [] };
        sampler?.end(gpuDone.all);
        // A frame is in the canvas and the environment is not mid-return: the html-in-canvas stage may copy it (a kept buffer holds it).
        if (canvas.dataset.drawn === undefined && !relight && !environmentDipped()) canvas.dataset.drawn = "";


        // Quality ladder: judged on what the frame cost, not on how often the browser asked for one.
        // The intro is not judged: its first frames pay for shader start-up.
        if (playIntro) loader.complete("frame");
        if (!still && !pinned && !introRunning && (quality > 0 || ladder.trialing) && gap > 0) {
          // `moved`: the hero scrolling away is the page's cost as much as the cube's (core/ladder, scroll activity).
          const verdict = ladder.push({ interval: gap, cpu: performance.now() - drawStart, gpu: gpuDone.latest, moved: pageY !== ladderY }, quality > 0);
          if (verdict === "down" && quality > 0) quality = (quality - 1) as QualityLevel;
          // A trial step-down that did not help: the cadence is the device's, not the scene's.
          else if (verdict === "up" && quality < 2) quality = (quality + 1) as QualityLevel;
          // The session keeps a level only once it is settled: a scene made mid-trial would never put the step back.
          if (!ladder.trialing) sessionQuality = quality;
        } else ladder.reset(); // A frame not judged starts the window over: no late-frame streak across it.
        ladderY = pageY;

        if (!still && parked()) {
          sampler?.rest();
          ladder.reset();
          return false;
        }
        return undefined;
      });
      return true;
    },

    setPointer(x, y, active) {
      // Leaving keeps the last position (the torch fades where it was), and eases the parallax home.
      if (active) {
        pointer = { x, y, active: true };
      } else {
        pointer = { ...pointer, active: false };
      }
      rig.setPointer(x, y, active);
      if (still && !parked()) wake();
    },

    setScroll(progress, height = 0) {
      heroH = height;
      const next = Math.min(1, Math.max(0, progress));
      if (next === scroll) return;
      const wasParked = parked();
      scroll = next;
      // Reduced motion ignores scroll (below 900 px the still cube still stands in its slot, which moves); a parked loop
      // stays parked until it leaves the park, and the frame that enters it draws the final state.
      if (still ? cssW < NARROW : !(wasParked && parked())) wake();
    },

    setSafeZone(zones) {
      const next = zones === null ? [] : Array.isArray(zones) ? zones : [zones as NdcRect];
      const same = (a: readonly NdcRect[], b: readonly NdcRect[]) =>
        a.length === b.length && a.every((r, i) => r.x0 === b[i].x0 && r.y0 === b[i].y0 && r.x1 === b[i].x1 && r.y1 === b[i].y1);
      if (same(next, safe)) return;
      safe = next.slice(0, MAX_ZONES);
      fillZones();
      // A parked loop has let go of the cube (nothing drawn here quiets under the type): a zone moving wakes nothing.
      if (still) wake();
    },

    setFraming(zones) {
      framing = zones;
      framingVersion++;
      if (still || !parked()) wake();
    },

    setFinale(rect) {
      const same = rect && finale && rect.x0 === finale.x0 && rect.y0 === finale.y0 && rect.x1 === finale.x1 && rect.y1 === finale.y1;
      if (same || rect === finale) return;
      // Contact's finale stands on the screen, not in the page: below 900 px the canvas is otherwise the hero's box
      // (scene.css), off screen by now, where no frame would be drawn to fix it. Set here, so the next frame is drawn fixed.
      if (!!rect !== !!finale) host?.toggleAttribute("data-finale", !!rect);
      finale = rect;
      wake();
    },

    setHover(index) {
      if (external === index) return;
      external = index;
      if (still || !parked()) wake();
    },

    setPickable(value) {
      pickable = value;
      if (!value && still) wake();
    },

    skipIntro() {
      if (!playIntro) return;
      loader.skip();
      wake();
    },

    setKilled(indices) {
      const next = new Set(indices);
      if (next.size === killed.size && [...next].every((i) => killed.has(i))) return;
      killed.clear();
      for (const i of next) killed.add(i);
      refill();
      wake();
    },

    kill(index, options) {
      // The cell may already be marked (the session's set updates first): the response still plays once.
      if (!killed.has(index)) {
        killed.add(index);
        refill();
      }
      if (!still && !parked() && !(kfx && kfx.cell === index)) {
        kfx = { start: performance.now(), total: options?.total && options.total > 0 ? options.total : SPEC_TOTAL, cell: index };
        lastKillAt = kfx.start;
        relight = null;
        holding = false;
        setEnvironmentDipped(true);
        clearBack();
      }
      wake();
    },

    press() {
      if (hovered !== null) onCell?.({ kind: "press", cell: info(hovered) });
    },

    drag(phase, dx = 0, dy = 0) {
      if (phase === "start") {
        dragging = true;
        rig.dragStart();
      } else if (phase === "move") {
        rig.dragBy(dx, dy);
      } else {
        dragging = false;
        rig.dragEnd();
      }
      if (!parked()) wake();
    },

    setQuality(level) {
      quality = level;
      pinned = true;
      ladder.reset();
      wake();
    },

    setPaused(value) {
      if (paused === value) return;
      paused = value;
      ladder.reset();
      if (!value) wake();
    },

    dispose() {
      host?.removeAttribute("data-finale");
      abort.abort(stage?.contextLost ? "context-lost" : "disposed");
      delete (window as unknown as { __pkScene?: unknown }).__pkScene;
      sampler?.dispose();
      sampler = null;
      if (stage) {
        const { gl } = stage;
        stage.dispose();
        timer?.dispose();
        timer = null;
        // After a context loss these objects are already gone; deleting them on the restored context is an error.
        if (!stage.contextLost) {
          for (const b of buffers) gl.deleteBuffer(b);
          for (const a of arrays) gl.deleteVertexArray(a);
          for (const p of programs) gl.deleteProgram(p);
        }
      }
      stage = null;
      programs.length = 0;
      buffers.length = 0;
      arrays.length = 0;
    },
  };
}
