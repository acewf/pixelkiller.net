import { stepSpring, type SpringOptions } from "../../motion/spring";
import { BASE_POSE, NARROW, slotView, TANF, viewFor, type SlotRect } from "../eras/camera";
import { FLOOR, HERO_ZOOM, UNIT } from "./handoff";

/**
 * The cube scene's camera: the era stage's camera (eras/camera.ts) in the cube's units, so the cube stands where every
 * era's object stands, at the same place on screen and in the same perspective (#28); a little backed off or lifted
 * where the hero's type needs it; pointer parallax, drag orbit with a spring back, and the scroll response, which
 * brings all of that back to the era stage's camera exactly by the hand-off (scene/handoff.ts). Pure maths, no GL.
 */

export type Vec3 = [number, number, number];

const rad = (deg: number) => (deg * Math.PI) / 180;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

/** The vertical field of view: the era stage's. */
export const FOV = 2 * Math.atan(TANF);
/** The intro's opening pitch: nearly straight down, so the cube reads as a 3x3 plan. */
const PLAN_PITCH = rad(88);
/** The camera never passes the pole, where the view would flip. */
const PITCH_MAX = rad(89);
/** Below this width (CSS px) the page uses its mobile sizes (dust, pixel ratio). */
export const MOBILE_WIDTH = 720;
/** The camera looks at the plan's centre on the floor, as the era stage's does. */
const TARGET: Vec3 = [0, FLOOR, 0];

/** The pointer tilts the cube up to 8 degrees each way at the edge of the viewport, on a spring (#28). */
const PARALLAX_YAW = rad(8);
const PARALLAX_PITCH = rad(8);
/** A little softer than the cursor's ticks, with a small overshoot. */
const TILT_SPRING: SpringOptions = { stiffness: 110, damping: 0.68 };

/** Drag: radians per pixel, the orbit limits, and the spring that brings it home. */
const DRAG_RATE = 0.006;
const DRAG_YAW_MAX = rad(110);
const DRAG_PITCH_MAX = rad(14);
const SPRING_STIFFNESS = 38;
const SPRING_DAMPING = 2 * Math.sqrt(SPRING_STIFFNESS) * 0.9;

type Mat4 = Float32Array;

export const mat4 = {
  /** a × b, column-major. */
  mul(a: Mat4, b: Mat4): Mat4 {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        o[c * 4 + r] =
          a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
    }
    return o;
  },
  perspective(fovy: number, aspect: number, near: number, far: number): Mat4 {
    const t = 1 / Math.tan(fovy / 2);
    const o = new Float32Array(16);
    o[0] = t / aspect;
    o[5] = t;
    o[10] = (far + near) / (near - far);
    o[11] = -1;
    o[14] = (2 * far * near) / (near - far);
    return o;
  },
  lookAt(eye: Vec3, centre: Vec3): Mat4 {
    const z = norm(sub(eye, centre));
    const x = norm(cross([0, 1, 0], z));
    const y = cross(z, x);
    return new Float32Array([
      x[0], y[0], z[0], 0,
      x[1], y[1], z[1], 0,
      x[2], y[2], z[2], 0,
      -dot(x, eye), -dot(y, eye), -dot(z, eye), 1,
    ]);
  },
  invert(a: Mat4): Mat4 {
    const o = new Float32Array(16);
    const b00 = a[0] * a[5] - a[1] * a[4];
    const b01 = a[0] * a[6] - a[2] * a[4];
    const b02 = a[0] * a[7] - a[3] * a[4];
    const b03 = a[1] * a[6] - a[2] * a[5];
    const b04 = a[1] * a[7] - a[3] * a[5];
    const b05 = a[2] * a[7] - a[3] * a[6];
    const b06 = a[8] * a[13] - a[9] * a[12];
    const b07 = a[8] * a[14] - a[10] * a[12];
    const b08 = a[8] * a[15] - a[11] * a[12];
    const b09 = a[9] * a[14] - a[10] * a[13];
    const b10 = a[9] * a[15] - a[11] * a[13];
    const b11 = a[10] * a[15] - a[11] * a[14];
    const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
    o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * d;
    o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * d;
    o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * d;
    o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * d;
    o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * d;
    o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * d;
    o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * d;
    o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * d;
    o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * d;
    o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * d;
    o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * d;
    o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * d;
    o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * d;
    o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * d;
    o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * d;
    o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * d;
    return o;
  },
  /** Transforms a point and divides by w. */
  transform(m: Mat4, v: Vec3): Vec3 {
    const w = m[3] * v[0] + m[7] * v[1] + m[11] * v[2] + m[15];
    return [
      (m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12]) / w,
      (m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13]) / w,
      (m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]) / w,
    ];
  },
};

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export interface CameraState {
  /** View-projection, column-major, ready for uniformMatrix4fv. */
  vp: Float32Array;
  ivp: Float32Array;
  eye: Vec3;
  distance: number;
  mobile: boolean;
}

export interface Ray {
  origin: Vec3;
  dir: Vec3;
}

/** The ray through a point of the viewport, given in NDC (y up). */
export function rayThrough(camera: CameraState, x: number, y: number): Ray {
  const a = mat4.transform(camera.ivp, [x, y, -1]);
  const b = mat4.transform(camera.ivp, [x, y, 1]);
  return { origin: a, dir: norm(sub(b, a)) };
}

/** Where a ray meets the horizontal plane at height `y`, as [x, z], or null when it does not. */
export function rayFloor(ray: Ray, y: number, maxDistance = 200): [number, number] | null {
  if (Math.abs(ray.dir[1]) < 1e-6) return null;
  const t = (y - ray.origin[1]) / ray.dir[1];
  if (t <= 0 || t > maxDistance) return null;
  return [ray.origin[0] + ray.dir[0] * t, ray.origin[2] + ray.dir[2] * t];
}

/** NDC position of a world point. */
export function projectToNdc(camera: CameraState, p: Vec3): [number, number] {
  const q = mat4.transform(camera.vp, p);
  return [q[0], q[1]];
}

export interface CameraRig {
  /** Pointer in viewport NDC (y up). Inactive eases the parallax back to rest. */
  setPointer(x: number, y: number, active: boolean): void;
  dragStart(): void;
  /** Pointer movement in CSS pixels. */
  dragBy(dx: number, dy: number): void;
  dragEnd(): void;
  /**
   * The intro's tilt, 0 looking straight down with the corner not yet turned toward the viewer
   * (the 3x3 plan), 1 at the rest pose. The pointer's parallax and drag fade in with it.
   */
  setIntro(tilt: number): void;
  /** Advances the eased and sprung values by `dt` seconds. `still` holds everything at rest. */
  step(dt: number, still: boolean): void;
  /**
   * Camera for the current state at this aspect ratio, viewport width (CSS px) and
   * hand-off progress (0..1). `stacked` forces the narrow framing (cube centred above the
   * headline); by default it is chosen below the era stage's NARROW. `fit` multiplies the
   * distance (above 1 shrinks the cube) when the framing needs more clearance from the type. With `slot` (below 900 px)
   * the cube stands in that box of the page instead, framed by it alone.
   */
  update(aspect: number, cssWidth: number, scroll: number, stacked?: boolean, fit?: number, lift?: number, slot?: SlotRect | null): CameraState;
  /** Current yaw and pitch offsets in radians (parallax plus drag), for tests and the debug hook. */
  readonly offsets: { yaw: number; pitch: number };
}

interface Pose {
  aspect: number;
  cssWidth: number;
  scroll: number;
  stacked?: boolean;
  fit?: number;
  /** Extra lens lift in NDC (stacked framing, when backing off is not enough). Gone by the hand-off, as `fit` is. */
  lift?: number;
  /** Yaw and pitch offsets (parallax, drag), radians. */
  yaw?: number;
  pitch?: number;
  /** Intro tilt, 0 plan view to 1 rest pose. */
  tilt?: number;
  /** Below 900 px: the hero's slot on screen, which the cube stands in (eras/camera `slotView`); no lift. */
  slot?: SlotRect | null;
}

/** 0 to 1 over the hand-off, eased: how far the rest pose has come back to the era stage's camera. */
const home = (scroll: number) => {
  const t = clamp(scroll);
  return t * t * (3 - 2 * t);
};

/**
 * The camera for a pose. Pure, so the scene can also ask where the cube would sit at rest. `scroll` is the hand-off's
 * progress (0 at rest, 1 at the hand-off): the back-off, the lift and the pointer's and drag's turn are gone by 1, and
 * the camera is the era stage's base camera standing back (`HERO_ZOOM`), its narrow one when `stacked`.
 */
export function poseCamera({ aspect, cssWidth, scroll, stacked, fit = 1, lift = 0, yaw: dy = 0, pitch: dp = 0, tilt = 1, slot }: Pose): CameraState {
  const mobile = !!slot || (stacked ?? cssWidth < NARROW);
  const cssHeight = cssWidth / aspect;
  const view = slot ? slotView(cssWidth, cssHeight, slot) : viewFor(mobile ? Math.min(cssWidth, NARROW - 1) : Math.max(cssWidth, NARROW), cssHeight);
  // A slot's scale frames the whole cube already (the era stage's fold stands back by none there either).
  const zoom = slot ? 1 : HERO_ZOOM;
  if (slot) lift = 0;
  const rest = 1 - home(scroll);
  const yaw = rad(BASE_POSE.yaw) * tilt + dy * rest;
  const pitch = Math.min(PITCH_MAX, PLAN_PITCH + (rad(BASE_POSE.pitch) - PLAN_PITCH) * tilt + dp * rest);
  const distance = (UNIT * cssHeight * (1 + (fit - 1) * rest)) / (2 * view.unit * zoom * TANF);
  const eye: Vec3 = [
    TARGET[0] + distance * Math.cos(pitch) * Math.sin(yaw),
    TARGET[1] + distance * Math.sin(pitch),
    TARGET[2] + distance * Math.cos(pitch) * Math.cos(yaw),
  ];
  const projection = mat4.perspective(FOV, aspect, 0.5, 500);
  projection[8] -= view.shift[0];
  projection[9] -= view.shift[1] + lift * rest;
  const vp = mat4.mul(projection, mat4.lookAt(eye, TARGET));
  return { vp, ivp: mat4.invert(vp), eye, distance, mobile };
}

export function createCameraRig(): CameraRig {
  let introTilt = 1;
  const target = { x: 0, y: 0 };
  const parallax = { x: { value: 0, velocity: 0 }, y: { value: 0, velocity: 0 } };
  const drag = { yaw: 0, pitch: 0, vYaw: 0, vPitch: 0, active: false };
  const offsets = { yaw: 0, pitch: 0 };

  return {
    offsets,
    setPointer(x, y, active) {
      target.x = active ? clamp(x, -1, 1) : 0;
      target.y = active ? clamp(y, -1, 1) : 0;
    },
    dragStart() {
      drag.active = true;
      drag.vYaw = 0;
      drag.vPitch = 0;
    },
    dragBy(dx, dy) {
      if (!drag.active) return;
      drag.yaw = clamp(drag.yaw + dx * DRAG_RATE, -DRAG_YAW_MAX, DRAG_YAW_MAX);
      drag.pitch = clamp(drag.pitch + dy * DRAG_RATE, -DRAG_PITCH_MAX, DRAG_PITCH_MAX);
    },
    dragEnd() {
      drag.active = false;
    },
    step(dt, still) {
      if (still) {
        parallax.x = { value: 0, velocity: 0 };
        parallax.y = { value: 0, velocity: 0 };
        drag.yaw = drag.pitch = drag.vYaw = drag.vPitch = 0;
      } else {
        stepSpring(parallax.x, target.x, dt, TILT_SPRING);
        stepSpring(parallax.y, target.y, dt, TILT_SPRING);
        if (!drag.active) {
          // Sub-stepped so a long frame cannot make the spring explode.
          const steps = Math.max(1, Math.ceil(dt / 0.008));
          const h = dt / steps;
          for (let i = 0; i < steps; i++) {
            drag.vYaw += (-SPRING_STIFFNESS * drag.yaw - SPRING_DAMPING * drag.vYaw) * h;
            drag.vPitch += (-SPRING_STIFFNESS * drag.pitch - SPRING_DAMPING * drag.vPitch) * h;
            drag.yaw += drag.vYaw * h;
            drag.pitch += drag.vPitch * h;
          }
        }
      }
      offsets.yaw = parallax.x.value * PARALLAX_YAW + drag.yaw;
      offsets.pitch = parallax.y.value * PARALLAX_PITCH + drag.pitch;
    },
    setIntro(tilt) {
      introTilt = clamp(tilt);
    },
    update(aspect, cssWidth, scroll, stacked, fit = 1, lift = 0, slot = null) {
      return poseCamera({
        aspect,
        cssWidth,
        scroll,
        stacked,
        fit,
        lift,
        yaw: offsets.yaw * introTilt,
        pitch: offsets.pitch * introTilt,
        tilt: introTilt,
        slot,
      });
    },
  };
}
