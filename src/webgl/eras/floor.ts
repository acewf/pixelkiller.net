/**
 * The base floor (spec #28, 3.4 and 5.5): the Datum grid (a line per cell, a heavier one every three), the pool of
 * light, the pointer's torch, the 3x3 plan and its orange cell, dust, and the light and shade the cubes in the air
 * throw. It is drawn at every scroll position in Work, under every era, on the dark ground or, near a light era, on
 * the ground its dawn and dusk ramps reach (ramps.ts). An era's GLSL (types.ts) is spliced in.
 *
 * Two programs per era:
 * - **full**: the floor with the era's seep, object and alive; it writes the depth the cubes are tested against;
 * - **seep-only**: the era's seep alone, starting from nothing, drawn over the neighbour's full program: what it adds
 *   as light adds, and what it paints with `pkPaint(colour, amount)` covers (premultiplied alpha).
 * The generic fallback (an era with no module yet) is the same two programs with no era GLSL: its seep is its glow
 * colour as light (`uGlow`), and its object is the plain plan.
 *
 * Text safety: from 900 px everything an era adds is drawn at 28% inside the text column (`uSafe`: its right edge
 * plus 30 px, feathered 70 px); below 900 px the two runs of text on screen (`uText`) quieten the scene under them.
 */
import { BASE, hexToRgb, type Rgb } from "@/theme/eras";
import { SDF } from "../glsl/sdf";
import { PRESENCE_GLSL } from "./build";
import { CAMERA_GLSL } from "./camera";
import { RAMP_GLSL } from "./ramps";
import type { EraGlsl } from "./types";

const v3 = (hex: string) => `vec3(${hexToRgb(hex).map((x) => x.toFixed(4)).join(", ")})`;

/**
 * How far a fragment is inside the text column (wide screens) and under a run of text (phones). Needs `uRes`
 * (CAMERA_GLSL) declared before it.
 */
export const SAFETY_GLSL = /* glsl */ `
uniform vec3 uSafe;
uniform vec4 uText;
uniform float uPx;
float pkTextSide(vec2 fc){ return (1.0 - smoothstep(uSafe.x - uSafe.y, uSafe.x + uSafe.y, fc.x)) * step(0.001, uSafe.z); }
float pkBand(float y, vec2 run){ return smoothstep(run.x - 56.0 * uPx, run.x + 8.0 * uPx, y) * (1.0 - smoothstep(run.y - 8.0 * uPx, run.y + 56.0 * uPx, y)); }
float pkUnderText(vec2 fc){ float y = uRes.y - fc.y; return max(pkBand(y, uText.xy), pkBand(y, uText.zw)); }
`;

/** The uniforms every floor program has (the director sets them; an era's own come from its module). */
export const FLOOR_UNIFORMS = [
  "uCam", "uR", "uU", "uF", "uShift", "uRes", "uSafe", "uText", "uPx",
  "uTime", "uPar", "uPtr", "uW", "uVin", "uVout", "uTint", "uGlow", "uGlowOn",
  "uCloud", "uHand", "uLight", "uDust", "uFade", "uBand", "uRamp",
] as const;
export type FloorUniform = (typeof FLOOR_UNIFORMS)[number];

export const FLOOR_VERTEX = /* glsl */ `#version 300 es
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0; gl_Position = vec4(p, 0.0, 1.0); }`;

const EMPTY: EraGlsl = { head: "", seep: "", object: "", alive: "" };

/** The bare floor's plan tiles (and the generic fallback's): the voxel pass's pieces of them are this colour too. */
export const TILE: Rgb = [0.3, 0.3, 0.32];

/**
 * The generic object (the bare floor's, and an era's until its module lands): the plan's nine squares as thin raised
 * tiles, each gated cell by cell, so the pieces that fly from them and land on them are matter, not paint. Their
 * colours are the voxel pass's at rest: the top's tone and lit rim, and two tones on the walls.
 */
const GENERIC: EraGlsl = {
  head: "",
  seep: "",
  object: /* glsl */ `
    float hT = 0.04 * step(0.0005, rest);
    vec2 pt = pkPlaneAt(rf, hT), tf = fract(pt + 1.5), tc = floor(pt + 1.5);
    float tm = min(min(tf.x, 1.0 - tf.x), min(tf.y, 1.0 - tf.y));
    vec3 tile = mix(vec3(${TILE}), ACC, step(tc.x, 0.5) * step(1.5, tc.y));
    if (hT > 0.0 && tm > 0.08 && max(abs(pt.x), abs(pt.y)) < 1.5 && pkPresent(pt, uVin, uVout) > 0.5) {
      col = mix(col, mix(tile * 0.98, tile * 1.45 + 0.05, 0.32 * (1.0 - smoothstep(0.08, 0.11, tm))), deco);
      zHit = dot(vec3(pt.x, hT, pt.y) - uCam, uF);
    } else if (hT > 0.0 && m > 0.08 && inPlan > 0.5 && pkPresent(p, uVin, uVout) > 0.5) {
      vec2 tw = abs(fract(pt + 1.5) - 0.5);
      col = mix(col, mix(vec3(${TILE}), ACC, isAcc) * (tw.x > tw.y ? 0.69 : 0.45), deco);
    }
`,
  alive: "",
};

/**
 * The floor's fragment shader: `full` with the era's object and depth, or its seep alone. (The GLSL carries no
 * comments: they would ship in the chunk. Its steps, in order:)
 * - the ray through the fragment, the floor point `p` it hits, and the view depth `zHit` the voxel pass tests against;
 * - text safety, and where the plan sits on screen (`sv`: the dust gathers round it, the light runs ahead there);
 * - the ground: dark, or a light era's, reached along its ramp; beside the text column the light runs ahead of the
 *   band, round the plan, and inside the column it does not;
 * - `pa`: how much the seep-only program has painted over what is under it (its light adds, its paint covers);
 * - the base floor (full only), then the era's colour as light on the floor (its ground tint, and an era with no module
 *   yet its glow), then the era's seep, object and alive.
 */
export function floorFragment(era: EraGlsl | null, full: boolean): string {
  const g = era ?? (full ? GENERIC : EMPTY);
  return /* glsl */ `#version 300 es
precision highp float;
out vec4 o;
${CAMERA_GLSL}
${SAFETY_GLSL}
${RAMP_GLSL}
${SDF}
${PRESENCE_GLSL}
uniform float uTime, uW, uVin, uVout, uGlowOn, uHand, uLight, uDust, uFade;
uniform vec2 uPar;
uniform vec3 uPtr, uTint, uGlow;
uniform vec4 uCloud;
const float PI = 3.14159265, TAU = 6.28318531;
const vec3 GROUND = ${v3(BASE.ground)}, INK = ${v3(BASE.ink)}, ACC = ${v3(BASE.accent)};
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
#define pkPaint(X, K) { float k_ = clamp((K), 0.0, 1.0); col = mix(col, (X), k_); pa += (1.0 - pa) * k_; }
${g.head}
void main(){
  vec2 fc = gl_FragCoord.xy;
  vec3 rd = pkRay(fc);
  float above = smoothstep(-0.003, 0.003, rd.y);
  vec3 rf = rd; rf.y = min(rf.y, -0.003);
  float vd = -uCam.y / rf.y;
  vec2 p = uCam.xz + rf.xz * vd;
  float zHit = vd * dot(rf, uF);
  float px = max(fwidth(p.x), fwidth(p.y));
  float textSide = pkTextSide(fc), under = pkUnderText(fc);
  float deco = (1.0 - uSafe.z * textSide) * (1.0 - 0.9 * under);
  float hush = (1.0 - 0.7 * textSide * step(0.5, uSafe.z)) * (1.0 - 0.86 * under);
  float flr = 1.0 - above;
  float r2 = dot(p, p), r = sqrt(r2), box = max(abs(p.x), abs(p.y));
  float seep = smoothstep(0.0, 0.5, uW), alive = smoothstep(0.72, 1.0, uW), rest = uVin * (1.0 - uVout);
  vec2 sv = (fc - (uShift * 0.5 + 0.5) * uRes) / uRes.y;
  float lead = 0.34 * uRes.y * step(0.001, uSafe.z) * exp(-(sv.x * sv.x * 9.0 + sv.y * sv.y * 4.0)) * smoothstep(uSafe.x + uSafe.y, uSafe.x + uSafe.y + 300.0 * uPx, fc.x);
  float lite;
  vec3 ground = pkGroundAt(fc, lead, lite);
  float dark = 1.0 - lite;
  vec3 ink = mix(INK, pkLiteInk(), lite);
  float pa = 0.0;
  vec2 q = ${g.grid ?? "p"};
  vec2 fw = fwidth(q);
  vec2 gq = abs(fract(q) - 0.5) / fw;
  float lineX = 1.0 - min(gq.x, 1.0), lineZ = 1.0 - min(gq.y, 1.0);
  float thin = 1.0 - smoothstep(0.3, 0.7, max(fw.x, fw.y));
${full ? baseFloor(g) : "  vec3 col = vec3(0.0);"}
  col += uTint * seep * dark;
  col += uGlow * 0.075 * seep * uGlowOn * exp(-r2 / 60.0) * dark * deco * flr;
  {
${g.seep}
  }
${full ? `  {\n${g.object}\n  }\n  {\n${g.alive}\n  }\n${FINISH}` : SEEP_FINISH}
}`;
}

/**
 * The base floor: the grid, the pool and the torch (on a light ground the whole floor is lit, a little more round the
 * plan), the plan's nine squares and its orange cell (every era takes these squares over and gives them back), the
 * light the cubes in the air throw on the floor and their shade, and each cell's contact shade, darkening its
 * footprint as its cubes come down on it (`uHand` is the hand-over in flight), and lifting just before they land, so a
 * hand-over (or the fold) run backwards from its end brings the shade in, not on in one step.
 */
const baseFloor = (g: EraGlsl) => /* glsl */ `
  vec3 col = ground;
  float minor = max(lineX, lineZ) * exp(-vd * 0.045) * thin;
  vec2 mq = (q - 1.5) / 3.0 - 0.5; vec2 gm = abs(fract(mq) - 0.5) / fwidth(mq);
  float major = (1.0 - min(min(gm.x, gm.y), 1.0)) * exp(-vd * 0.016) * (1.0 - smoothstep(0.3, 0.7, max(fw.x, fw.y) / 3.0));
  float pool = exp(-r2 / 90.0);
  vec2 tc = p - uPtr.xy; float torch = exp(-dot(tc, tc) / 5.0) * uPtr.z;
  float lit = mix(pool + torch * 0.7, 0.45 + 0.55 * pool + torch * 0.3, lite);
  col += INK * 0.05 * lit * dark * hush * flr;
  col = mix(col, ink, clamp(minor * 0.17 + major * 0.36, 0.0, 1.0) * lit * hush * mix(1.0, 0.8, lite) * flr);
  float ringLine = 1.0 - smoothstep(0.0, px * 1.5, abs(box - 2.0));
  col = mix(col, ink, ringLine * 0.1 * lit * hush * flr * (1.0 - rest));
  float inPlan = step(box, 1.5);
  vec2 ci = clamp(floor(p + 1.5), 0.0, 2.0), f = fract(p + 1.5);
  float m = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
  float isAcc = step(ci.x, 0.5) * step(1.5, ci.y);
  float occ = 0.34 + 0.33 * floor(hash(ci + 3.0) * 2.99);
  float sq = smoothstep(0.06, 0.06 + px * 1.5, m), ol = sq * (1.0 - smoothstep(0.10, 0.10 + px * 1.5, m));
  float planA = inPlan * (1.0 - (${g.take ?? "0.0"})) * flr;
  col = mix(col, ink, (sq * occ * 0.16 + ol * 0.3) * planA * hush);
  col = mix(col, ACC, sq * isAcc * 0.66 * planA * hush);
  vec2 ac = p - vec2(-1.0, 1.0);
  col += ACC * exp(-dot(ac, ac) / 6.0) * 0.3 * dark * flr * hush * (${g.accGlow ?? "1.0"});
  col += uCloud.rgb * uCloud.a * exp(-r2 / 16.0) * 0.22 * dark * hush * flr;
  col *= 1.0 - 0.16 * uCloud.a * exp(-r2 / 7.0) * flr;
  float landAt = 1.0 - (1.0 - pkDelay(p)) * PK_STAGGER;
  col *= 1.0 - 0.24 * smoothstep(landAt - 0.3, landAt, uHand) * (1.0 - smoothstep(landAt - 0.08, landAt, uHand)) * step(box, 2.5) * step(0.001, uHand) * flr;
`;

/**
 * Dust in the light, as in the hero (up to two depths, drifting, shifting against the pointer); a kill's dip (it dims
 * the floor as it dims the cube's environment, and Back brings it back); the vignette; and the depth the cubes are
 * tested against.
 */
const FINISH = /* glsl */ `
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    if (fi >= uDust) break;
    float sc = (38.0 + 30.0 * fi) * uPx;
    vec2 g = (fc + uPar * (10.0 + 16.0 * fi) * uPx + vec2(uTime * (2.5 + fi * 2.0), uTime * (1.2 + fi)) * uPx) / sc;
    vec2 id = floor(g), gf = fract(g) - 0.5; float h = hash(id + fi * 17.0);
    vec2 off = (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.7;
    float mote = (1.0 - smoothstep(0.0, (1.1 + h) * uPx / sc, length(gf - off))) * step(0.82, h) * (0.35 + 0.65 * sin(uTime * (0.6 + h) + h * 40.0) * 0.5 + 0.325);
    col += INK * mote * (0.16 + 0.2 * fi) * dark * (0.25 + 0.75 * exp(-dot(sv, sv) * 3.0)) * (1.0 - 0.6 * textSide) * (1.0 - 0.7 * under);
  }
  col = mix(ground, col, uLight);
  vec2 nd = fc / uRes * 2.0 - 1.0;
  col *= 1.0 - 0.22 * dot(nd * 0.62, nd * 0.62) * dark;
  o = vec4(col, 1.0);
  gl_FragDepth = above > 0.5 ? 1.0 : pkDepth(zHit);
`;

/**
 * The seep-only program's end, drawn over the full program with premultiplied alpha: its light adds, and what it
 * paints (`pkPaint`) covers what is under it. No depth.
 */
const SEEP_FINISH = /* glsl */ `
  vec2 nd = fc / uRes * 2.0 - 1.0;
  float k = uLight * uFade;
  o = vec4(max(col, 0.0) * (1.0 - 0.22 * dot(nd * 0.62, nd * 0.62) * dark) * k, pa * k);
`;
