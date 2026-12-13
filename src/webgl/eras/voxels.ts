/**
 * The hand-over's cubes (spec #28, 3.2). One pool of cubes, the same count in every object: the plan's nine
 * squares cut into pieces (81, or 36 below 900 px) come first and are the same pieces in every object; each
 * object's body fills the rest, and what it does not need is parked at size zero.
 *
 * One instance buffer holds the hand-over in flight: each cube's rest place and size in the object leaving (A) and
 * the one arriving (B), its four colours, a seed and its two times (30 floats). The buffer is rebuilt only when a
 * different hand-over starts; a cube's place is then a function of `h` alone, so the flight scrubs and reverses.
 * The cubes are drawn on the shared unit cube and lighting chunk (glsl/voxel), in the floor's camera, tested
 * against the depth the floor wrote. A second instance buffer carries an era's own cubes (the Gamesys win), placed
 * by its script frame by frame.
 */
import { BASE, hexToRgb, type Hex, type Rgb } from "@/theme/eras";
import { linkProgram, uniformLocations } from "../core/program";
import { UNIT_CUBE_STRIDE, UNIT_CUBE_VERTICES, unitCube, VOXEL } from "../glsl/voxel";
import { createRng, type Rng } from "../scene/random";
import { cubeTimes } from "./build";
import { CAMERA_GLSL } from "./camera";
import { SAFETY_GLSL } from "./floor";
import { RAMP_GLSL } from "./ramps";
import type { V3, Vox } from "./types";

/** Floats per cube: A and B rest (place, size), colours at rest and in flight at both ends, seed, two times. */
export const STRIDE = 30;
/** The pool: plan pieces and the most body an object may have, from 900 px up and below. */
export const POOL = { wide: { plan: 81, body: 216 }, narrow: { plan: 36, body: 54 } } as const;
export const poolSize = (narrow: boolean) => POOL[narrow ? "narrow" : "wide"].plan + POOL[narrow ? "narrow" : "wide"].body;

/** The orange accent: the orange cell's pieces are this colour in every object, at rest and in the air. */
export const ACC: Rgb = hexToRgb(BASE.accent);

export const rgbs = (list: readonly Hex[]): Rgb[] => list.map(hexToRgb);

/** What an object's builder needs: the cut, and a seeded generator so an object is the same on every mount. */
export interface VoxelKit {
  narrow: boolean;
  /** Pieces along a plan square's side: 3, or 2 below 900 px. */
  n: number;
  /** Body pieces are this many times longer below 900 px (fewer, larger cubes). */
  q: number;
  r: Rng;
  pick<T>(list: readonly T[]): T;
}

export function createKit(narrow: boolean, seed: number): VoxelKit {
  const r = createRng(seed);
  return { narrow, n: narrow ? 2 : 3, q: narrow ? 2 : 1, r, pick: (list) => list[Math.floor(r() * list.length)] };
}

const vox = (p: V3, s: V3, c: Rgb, f: Rgb): Vox => ({ p, s, c, f });

/**
 * The plan's nine squares as n x n pieces each, always in the same order (row by row from the back left, each
 * square's pieces row by row). `width` is a square's side, `height` the pieces' height, `y` their centre. The
 * orange cell's pieces are orange.
 */
export function planPieces(
  kit: VoxelKit,
  width: number,
  height: number,
  y: number,
  colour: (cx: number, cz: number) => Rgb,
  flight: readonly Rgb[],
): Vox[] {
  const { n } = kit;
  const out: Vox[] = [];
  for (let cz = 0; cz < 3; cz++)
    for (let cx = 0; cx < 3; cx++)
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const orange = cx === 0 && cz === 2;
          const p: V3 = [cx - 1 + ((i + 0.5) / n - 0.5) * width, y, cz - 1 + ((j + 0.5) / n - 0.5) * width];
          out.push(vox(p, [width / n, height, width / n], orange ? ACC : colour(cx, cz), orange ? ACC : kit.pick(flight)));
        }
  return out;
}

/** The plan's squares as markings, not bodies: size zero, so cubes grow out of them and shrink back into them. */
export const planMarkings = (kit: VoxelKit, flight: readonly Rgb[]) =>
  planPieces(kit, 0.84, 0.02, 0.011, () => [0.3, 0.3, 0.32], flight).map((v) => vox(v.p, [0, 0, 0], v.c, v.f));

/** A square band round the plan from `r0` to `r1`, cut into pieces about `len` long; `make(x, z, sx, sz)` builds one. */
export function ring(r0: number, r1: number, len: number, make: (x: number, z: number, sx: number, sz: number) => Vox): Vox[] {
  const wd = r1 - r0;
  const rc = (r0 + r1) / 2;
  const m = Math.max(1, Math.round((2 * r1 - wd) / len));
  const L = (2 * r1 - wd) / m;
  const out: Vox[] = [];
  for (let s = 0; s < 4; s++)
    for (let k = 0; k < m; k++) {
      const a = -r1 + (k + 0.5) * L;
      out.push(s === 0 ? make(a, -rc, L, wd) : s === 1 ? make(rc, a, wd, L) : s === 2 ? make(-a, rc, L, wd) : make(-rc, -a, wd, L));
    }
  return out;
}

/**
 * A body spread over the pool's body slots in order of angle round the plan, so neighbours fly to neighbours; the
 * slots between are parked cubes, at size zero where `park(k)` puts them.
 */
export function body(kit: VoxelKit, list: readonly Vox[], park: (k: number) => V3, flight: readonly Rgb[]): Vox[] {
  const slots = POOL[kit.narrow ? "narrow" : "wide"].body;
  if (list.length > slots) throw new Error(`a body of ${list.length} cubes is over the pool's ${slots}`);
  const out: (Vox | null)[] = new Array(slots).fill(null);
  const sorted = [...list].sort((a, b) => Math.atan2(a.p[2] - 0.5, a.p[0]) - Math.atan2(b.p[2] - 0.5, b.p[0]));
  sorted.forEach((v, k) => (out[Math.floor((k * slots) / sorted.length)] = v));
  return out.map((v, k) => v ?? vox(park(k), [0, 0, 0], kit.pick(flight), kit.pick(flight)));
}

/** A random point inside the plan, for spares with nowhere better to be. */
export const inPlan = (kit: VoxelKit) => (): V3 => [kit.r() * 2.6 - 1.3, 0, kit.r() * 2.6 - 1.3];

/**
 * The bare floor's object, and every era's until its module lands: the plan's squares as markings, no body, spares
 * parked inside the plan. With an era's flight colours it is the generic fallback's voxel line.
 */
export function datumVoxels(narrow: boolean, flight: readonly Rgb[], seed = 1): Vox[] {
  const kit = createKit(narrow, seed);
  return [...planMarkings(kit, flight), ...body(kit, [], inPlan(kit), flight)];
}

/** Loads one hand-over into `out`: object `a` leaving, object `b` arriving, a cube per pool slot. */
export function fillPair(a: readonly Vox[], b: readonly Vox[], seeds: Float32Array, out: Float32Array): void {
  for (let k = 0; k < a.length; k++) {
    const A = a[k];
    const B = b[k];
    const o = k * STRIDE;
    out.set(A.p, o);
    out.set(A.s, o + 3);
    out.set(B.p, o + 6);
    out.set(B.s, o + 9);
    out.set(A.c, o + 12);
    out.set(A.f, o + 15);
    out.set(B.f, o + 18);
    out.set(B.c, o + 21);
    out.set(seeds.subarray(k * 4, k * 4 + 4), o + 24);
    const [t0, t1] = cubeTimes([A.p[0], A.p[2]], [B.p[0], B.p[2]]);
    out[o + 28] = t0;
    out[o + 29] = t1;
  }
}

/** Four seeds per cube, the same for every hand-over. */
export const poolSeeds = (count: number) => Float32Array.from({ length: count * 4 }, createRng(20040611));

/* ------------------------------------------------------------------ the cube program */

const ATTRIBUTES = [3, 3, 3, 3, 3, 3, 3, 3, 4, 2] as const;

/**
 * A cube's place. An era's own cubes (the Gamesys win, `uBurst`) are placed, sized and coloured by its script, and
 * tumble. A hand-over's cube is drawn only between its two times (at rest at either end the floor pass draws it); the
 * cloud turns as it crosses and keeps clear of the text column; a cube parked at size zero at one end keeps its other
 * end's size in the air and grows or shrinks only at that end, and a marking at both ends (the bare floor's squares)
 * flies at the pool's air size; slabs and tiles become cubes in the air; and they make whole turns, so they are square
 * again on landing. (No comments in the GLSL: they would ship in the chunk.)
 */
const VERTEX = /* glsl */ `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec2 aUv;
layout(location=3) in vec3 iPA;
layout(location=4) in vec3 iSA;
layout(location=5) in vec3 iPB;
layout(location=6) in vec3 iSB;
layout(location=7) in vec3 iCA;
layout(location=8) in vec3 iFA;
layout(location=9) in vec3 iFB;
layout(location=10) in vec3 iCB;
layout(location=11) in vec4 iSeed;
layout(location=12) in vec2 iT;
${CAMERA_GLSL}
${VOXEL}
uniform float uH, uTime, uLift, uBias, uAir, uBurst;
out vec3 vN, vW, vCol; out vec2 vLocal; out float vFlash;
const float PI = 3.14159265, TAU = 6.28318531;
void main(){
  vec3 axis = normalize(iSeed.yzw - 0.5 + vec3(0.0, 1e-3, 0.0));
  vec3 p, scl; float ang;
  if (uBurst > 0.5) {
    p = iPA; scl = iSA; vCol = iCA; vFlash = 0.0;
    ang = uTime * (2.0 + 5.0 * iSeed.w) + iSeed.x * 6.0;
  } else {
    if (!(uH > iT.x && uH < iT.y)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float t = clamp((uH - iT.x - iSeed.x * 0.06) / max(iT.y - iT.x - 0.06, 0.02), 0.0, 1.0);
    float et = t * t * (3.0 - 2.0 * t), arc = sin(PI * t), air = pow(arc, 0.85);
    float a0 = iSeed.z * TAU + (t - 0.5) * 2.2;
    vec3 dir = vec3(cos(a0), 0.0, sin(a0));
    float spread = (0.4 + 1.9 * iSeed.w) * uLift * (1.0 - 0.6 * uBias * max(dot(dir, -uR), 0.0));
    p = mix(iPA, iPB, et) + (dir * spread + vec3(0.0, (1.0 + 2.3 * iSeed.y) * uLift, 0.0)) * air;
    p.y += 0.1 * arc * sin(uTime * (0.7 + iSeed.x) + iSeed.z * 30.0);
    vec3 sa = iSA, sb = iSB;
    float za = step(dot(sa, sa), 1e-8), zb = step(dot(sb, sb), 1e-8);
    float both = za * zb * uAir;
    sa = mix(sa, vec3(max(max(max(sb.x, sb.y), sb.z), both)), za);
    sb = mix(sb, vec3(max(max(max(iSA.x, iSA.y), iSA.z), both)), zb);
    scl = mix(sa, sb, et);
    scl = mix(scl, vec3(max(max(scl.x, scl.y), scl.z)), 0.85 * arc) * (1.0 - 0.16 * arc);
    scl *= mix(1.0, smoothstep(0.0, 0.2, t), za) * mix(1.0, 1.0 - smoothstep(0.78, 1.0, t), zb);
    ang = (1.0 + floor(iSeed.x * 2.99)) * TAU * et + arc * 0.5 * sin(uTime * (0.5 + iSeed.w) + iSeed.y * 20.0);
    vCol = mix(mix(iCA, iFA, smoothstep(0.0, 0.14, t)), mix(iFB, iCB, smoothstep(0.86, 1.0, t)), smoothstep(0.38, 0.62, t));
    vFlash = max(1.0 - smoothstep(0.0, 0.1, t), smoothstep(0.9, 1.0, t)) * step(1e-4, t) * step(t, 0.9999);
  }
  vec3 w = p + pkRot(aPos * scl, axis, ang);
  vN = pkRot(aNor, axis, ang);
  vW = w;
  vLocal = aUv;
  gl_Position = pkClip(w);
}`;

/**
 * A cube's colour: three tones by face, as on the cube and on the bosses, so a cube at rest matches the object it came
 * from; a lit edge; a flash as it lets go and lands; and behind text it goes back to the ground's colour (a dark era's
 * tint, or the ramp's), as every era layer does.
 */
const FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec3 vN, vW, vCol; in vec2 vLocal; in float vFlash;
out vec4 o;
${CAMERA_GLSL}
${VOXEL}
${SAFETY_GLSL}
${RAMP_GLSL}
uniform vec3 uFlash, uTint;
void main(){
  vec3 n = normalize(vN);
  vec3 col = vCol * (pkFaceTone(n) + 0.06);
  col += vCol * pow(1.0 - max(dot(n, normalize(uCam - vW)), 0.0), 3.0) * 0.3;
  col = pkLitEdge(col, vCol, vLocal, 0.32);
  col = pkVoxelFlash(col, vFlash, uFlash);
  vec2 fc = gl_FragCoord.xy;
  float lite;
  vec3 ground = pkGroundAt(fc, 0.0, lite) + uTint * (1.0 - lite);
  o = vec4(mix(col, ground, max(0.82 * pkTextSide(fc), 0.93 * pkUnderText(fc))), 1.0);
}`;

const UNIFORMS = [
  "uCam", "uR", "uU", "uF", "uShift", "uRes", "uH", "uTime", "uLift", "uBias", "uAir", "uBurst",
  "uFlash", "uTint", "uSafe", "uText", "uPx", "uBand", "uRamp",
] as const;
export type VoxelUniform = (typeof UNIFORMS)[number];

export interface VoxelPass {
  program: WebGLProgram;
  at: Record<VoxelUniform, WebGLUniformLocation | null>;
  /** Uploads a filled pair. */
  load(data: Float32Array): void;
  /** Draws `count` cubes; the program is bound and its uniforms set by the caller. */
  draw(count: number): void;
  /** Uploads and draws an era's own cubes (the burst) from their own buffer, with `uBurst` set by the caller. */
  drawBurst(data: Float32Array, count: number): void;
  dispose(): void;
}

/** Links the cube program and builds its buffers. Null when it fails or the context goes. */
export async function createVoxelPass(gl: WebGL2RenderingContext, signal?: AbortSignal): Promise<VoxelPass | null> {
  const program = await linkProgram(gl, VERTEX, FRAGMENT, "era voxels", signal);
  if (!program || gl.isContextLost()) return null;
  const at = uniformLocations(gl, program, UNIFORMS);
  const mesh = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
  gl.bufferData(gl.ARRAY_BUFFER, unitCube(), gl.STATIC_DRAW);
  /** A vertex array over the shared cube and an instance buffer of its own. */
  const instanced = () => {
    const vao = gl.createVertexArray();
    const buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, UNIT_CUBE_STRIDE, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, UNIT_CUBE_STRIDE, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, UNIT_CUBE_STRIDE, 24);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    let offset = 0;
    ATTRIBUTES.forEach((size, i) => {
      gl.enableVertexAttribArray(3 + i);
      gl.vertexAttribPointer(3 + i, size, gl.FLOAT, false, STRIDE * 4, offset * 4);
      gl.vertexAttribDivisor(3 + i, 1);
      offset += size;
    });
    gl.bindVertexArray(null);
    return { vao, buffer };
  };
  const pair = instanced();
  const burst = instanced();
  const draw = (set: { vao: WebGLVertexArrayObject }, count: number) => {
    gl.bindVertexArray(set.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, UNIT_CUBE_VERTICES, count);
    gl.bindVertexArray(null);
  };
  return {
    program,
    at,
    load(data) {
      gl.bindBuffer(gl.ARRAY_BUFFER, pair.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    },
    draw: (count) => draw(pair, count),
    drawBurst(data, count) {
      gl.bindBuffer(gl.ARRAY_BUFFER, burst.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * STRIDE), gl.DYNAMIC_DRAW);
      draw(burst, count);
    },
    dispose() {
      if (gl.isContextLost()) return;
      gl.deleteProgram(program);
      for (const set of [pair, burst]) {
        gl.deleteVertexArray(set.vao);
        gl.deleteBuffer(set.buffer);
      }
      gl.deleteBuffer(mesh);
    },
  };
}
