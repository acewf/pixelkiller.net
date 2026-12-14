/**
 * The era stage's camera (spec #28, 3.3). Each era has a pose on the same floor; the camera blends between
 * poses by build. The lens is shifted, not turned, so the plan stays at one anchor on screen. One projection,
 * written here in TypeScript and generated into GLSL from the same constants, serves the floor shader, the voxel
 * pass and the props.
 */

/** Half the vertical field of view. */
const HALF_FOV = (20 * Math.PI) / 180;
export const TANF = Math.tan(HALF_FOV);
/** The depth range the floor writes and the cubes test against (world units along the view). */
export const NEAR = 0.5;
export const FAR = 200;

export interface Pose {
  /** Degrees about the vertical. */
  yaw: number;
  /** Degrees down from the horizon. */
  pitch: number;
  /** Scale of the plan on screen. */
  zoom: number;
  /** Shift of the target along the floor's z. */
  tz: number;
  /**
   * Shift of the target along the floor's x, and up from it: where an era's object is not centred on the plan, or stands
   * tall, the camera looks at its middle, so every era sits at the same place on screen (r1 #10).
   */
  tx?: number;
  ty?: number;
}

/** The bare floor's view, and where every era's view blends from. */
export const BASE_POSE: Required<Pose> = { yaw: -32, pitch: 38, zoom: 1, tz: 0, tx: 0, ty: 0 };
/** The most the pointer turns the camera (degrees). */
export const POINTER_YAW = 2.6;
export const POINTER_PITCH = 1.4;

/** The screen the camera draws on: CSS size, the plan's size in px, and where the plan sits (NDC). */
export interface View {
  width: number;
  height: number;
  /** CSS pixels per floor unit at zoom 1. */
  unit: number;
  shift: readonly [number, number];
}

/** Below this width (CSS px) each scene stands in its slot of the page (`slotView`) and the plan is cut in coarser pieces. */
export const NARROW = 900;

export function viewFor(width: number, height: number): View {
  const narrow = width < NARROW;
  return {
    width,
    height,
    unit: narrow ? Math.min(width * 0.135, height * 0.07) : Math.min(width * 0.066, height * 0.105),
    shift: narrow ? [0, 0.44] : [0.42, -0.06],
  };
}

/**
 * Below 900 px each scene stands in a slot of the page's flow (`[data-slot]`: the hero's cube, each era's object, the
 * close before Roles), and scrolls with it: the canvases stay fixed, and each frame the lens is shifted onto the slot's
 * box on screen (CSS px from the viewport's top left) and the drawing kept inside it. `unit` is the slot's CSS px per
 * floor unit.
 */
export interface SlotRect {
  left: number;
  top: number;
  width: number;
  height: number;
  unit: number;
  /** How far down the slot the plan's anchor sits (0..1): the cube stands over it, an era's object round it. */
  aim: number;
}

/**
 * CSS px per floor unit, as a share of a slot's shorter side (the cube's slots frame the whole cube, an era's its
 * object), and where the anchor sits in it.
 */
export const SLOT_UNIT = { cube: 0.155, era: 0.155 } as const;
const SLOT_AIM = { cube: 0.7, era: 0.5 } as const;

/** A slot's box on screen as the scene frames it; a box wholly off the screen is held just past its edge. */
export function slotRect(box: { left: number; top: number; width: number; height: number }, kind: keyof typeof SLOT_UNIT, vh: number): SlotRect {
  const top = box.top + box.height < 0 ? -box.height - 8 : box.top > vh ? vh + 8 : box.top;
  return { left: box.left, top, width: box.width, height: box.height, unit: Math.min(box.width, box.height) * SLOT_UNIT[kind], aim: SLOT_AIM[kind] };
}

/** The slot `t` of the way from `a` to `b`: a hand-over's anchor, from the slot it leaves to the one it lands in. */
export function lerpSlot(a: SlotRect, b: SlotRect, t: number): SlotRect {
  const m = (x: number, y: number) => x + (y - x) * t;
  return { left: m(a.left, b.left), top: m(a.top, b.top), width: m(a.width, b.width), height: m(a.height, b.height), unit: m(a.unit, b.unit), aim: m(a.aim, b.aim) };
}

/** The camera's screen with the plan's anchor on a slot's aim, at the slot's scale. */
export function slotView(width: number, height: number, slot: SlotRect): View {
  return {
    width,
    height,
    unit: slot.unit,
    shift: [((slot.left + slot.width / 2) / width) * 2 - 1, 1 - ((slot.top + slot.height * slot.aim) / height) * 2],
  };
}

/** A slot's box in a canvas's device px, GL's way up (`[x0, y0, x1, y1]`, y from the bottom): its scissor and its clip. */
export function slotPixels(slot: SlotRect, dpr: number, canvasHeight: number): [number, number, number, number] {
  return [slot.left * dpr, canvasHeight - (slot.top + slot.height) * dpr, (slot.left + slot.width) * dpr, canvasHeight - slot.top * dpr];
}

/** Scissors a context to a slot's box (`slotPixels`), whole device px out, none below 0. */
export function scissorTo(gl: WebGL2RenderingContext, box: readonly [number, number, number, number]): void {
  const x = Math.max(0, Math.floor(box[0]));
  const y = Math.max(0, Math.floor(box[1]));
  gl.scissor(x, y, Math.max(0, Math.ceil(box[2]) - x), Math.max(0, Math.ceil(box[3]) - y));
}

/** No clip: a box round every canvas. */
export const NO_CLIP = [-1e6, -1e6, 1e6, 1e6] as const;
/** How far inside a slot's edge what it draws fades in, as a share of its shorter side: the slot has no drawn border. */
export const CLIP_FEATHER = 0.2;
/** A slot's feather in device px. */
export const clipFeather = (slot: SlotRect, dpr: number) => CLIP_FEATHER * Math.min(slot.width, slot.height) * dpr;

/**
 * A slot's clip in GLSL: `pkClip(fc)` is 1 inside the box (`uClip`, device px from the bottom left) rounded by `uClipF`,
 * fading to 0 over `uClipF` px inside its edge, and 0 outside. Light and floors drawn in a slot fade out before its edge,
 * as a pool round the object rather than a panel, so nothing a scene draws reaches past it.
 */
export const CLIP_GLSL = /* glsl */ `
uniform vec4 uClip;
uniform float uClipF;
float pkClip(vec2 fc){
  vec2 q = abs(fc - (uClip.xy + uClip.zw) * 0.5) - (uClip.zw - uClip.xy) * 0.5 + uClipF;
  return smoothstep(0.0, uClipF, uClipF - length(max(q, 0.0)) - min(max(q.x, q.y), 0.0));
}
`;

/**
 * A docked stage's screen (a project page): the canvas is a box beside the text, not the whole screen, so the plan sits
 * at its centre and fills about four fifths of its width, as a phone's full-screen view does.
 */
export function dockView(width: number, height: number): View {
  return { width, height, unit: Math.min(width * 0.13, height * 0.17), shift: [0, -0.04] };
}

type V3 = [number, number, number];

export interface Camera {
  pos: V3;
  /** Forward, right and up, unit vectors. */
  f: V3;
  r: V3;
  u: V3;
  /** Radians. */
  yaw: number;
  pitch: number;
}

export function makeCamera(pose: Pose, view: View): Camera {
  const th = (pose.yaw * Math.PI) / 180;
  const ph = (pose.pitch * Math.PI) / 180;
  const f: V3 = [-Math.sin(th) * Math.cos(ph), -Math.sin(ph), -Math.cos(th) * Math.cos(ph)];
  const rl = Math.hypot(f[2], f[0]);
  const r: V3 = [-f[2] / rl, 0, f[0] / rl];
  const u: V3 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const d = view.height / 2 / (view.unit * pose.zoom * TANF);
  return { f, r, u, pos: [(pose.tx ?? 0) - f[0] * d, (pose.ty ?? 0) - f[1] * d, pose.tz - f[2] * d], yaw: th, pitch: ph };
}

/** Blends the base pose toward each era's pose by its weight (a build, eased); weights are normalised above 1. */
export function blendPoses(weighted: readonly (readonly [Pose, number])[]): Required<Pose> {
  const sum = Math.max(1, weighted.reduce((a, [, k]) => a + k, 0));
  const out = { ...BASE_POSE };
  for (const [pose, k] of weighted)
    for (const key of Object.keys(out) as (keyof Pose)[]) out[key] += ((pose[key] ?? BASE_POSE[key]) - BASE_POSE[key]) * (k / sum);
  return out;
}

/** A world point on screen: CSS px from the top left, and CSS px per world unit at its depth. */
export function project(cam: Camera, view: View, x: number, y: number, z: number): { x: number; y: number; s: number } {
  const vx = x - cam.pos[0];
  const vy = y - cam.pos[1];
  const vz = z - cam.pos[2];
  const zc = vx * cam.f[0] + vy * cam.f[1] + vz * cam.f[2];
  const xc = (vx * cam.r[0] + vz * cam.r[2]) / (zc * TANF * (view.width / view.height)) + view.shift[0];
  const yc = (vx * cam.u[0] + vy * cam.u[1] + vz * cam.u[2]) / (zc * TANF) + view.shift[1];
  return { x: (xc * 0.5 + 0.5) * view.width, y: (1 - (yc * 0.5 + 0.5)) * view.height, s: view.height / 2 / (zc * TANF) };
}

/** The floor point (x, z) under a screen point, or null above the horizon. */
export function floorAt(cam: Camera, view: View, sx: number, sy: number): [number, number] | null {
  const nx = (sx / view.width) * 2 - 1;
  const ny = 1 - (sy / view.height) * 2;
  const a = (nx - view.shift[0]) * (view.width / view.height) * TANF;
  const b = (ny - view.shift[1]) * TANF;
  const d = [cam.f[0] + a * cam.r[0] + b * cam.u[0], cam.f[1] + b * cam.u[1], cam.f[2] + a * cam.r[2] + b * cam.u[2]];
  if (d[1] > -0.01) return null;
  const t = -cam.pos[1] / d[1];
  return [cam.pos[0] + d[0] * t, cam.pos[2] + d[2] * t];
}

const f = (n: number) => (Number.isInteger(n) ? `${n}.0` : String(n));

/**
 * The same camera in GLSL: the uniforms (`uCam`, `uR`, `uU`, `uF`, `uShift`, `uRes` in device px), the ray
 * through a fragment (`pkRay`), a horizontal plane's hit (`pkPlaneAt`), a world point's clip position (`pkClip`,
 * for the cubes) and the depth the floor writes for a view distance (`pkDepth`), which matches `pkClip`'s.
 */
export const CAMERA_GLSL = /* glsl */ `
uniform vec3 uCam, uR, uU, uF;
uniform vec2 uShift, uRes;
const float PK_TANF = ${f(TANF)};
const float PK_NEAR = ${f(NEAR)}, PK_FAR = ${f(FAR)};
vec3 pkRay(vec2 fc){
  vec2 ndc = fc / uRes * 2.0 - 1.0;
  return normalize(uF + (ndc.x - uShift.x) * (uRes.x / uRes.y) * PK_TANF * uR + (ndc.y - uShift.y) * PK_TANF * uU);
}
vec2 pkPlaneAt(vec3 rd, float y){ return (uCam + rd * ((y - uCam.y) / rd.y)).xz; }
float pkDepth(float zc){ return clamp((zc - PK_NEAR) / (PK_FAR - PK_NEAR), 0.0, 1.0); }
vec4 pkClip(vec3 w){
  vec3 v = w - uCam; float zc = dot(v, uF);
  return vec4(dot(v, uR) / (PK_TANF * uRes.x / uRes.y) + uShift.x * zc, dot(v, uU) / PK_TANF + uShift.y * zc, (pkDepth(zc) * 2.0 - 1.0) * zc, zc);
}
`;
