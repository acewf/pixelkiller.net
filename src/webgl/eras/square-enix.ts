/**
 * 03 Square Enix: the expedition (spec #28, 4.6). Loaded by the director when its section is near.
 *
 * - Seep: torch-gold light; grid lines near the plan become carved channels with glyph ticks; embers rise.
 * - Object: a stepped stone dais lands round the plan, with a pillar at each corner; the nine squares become pressure
 *   plates. Boxes, sphere-traced, so the tall pillars keep clean edges.
 * - Alive: as the section scrolls by, the plates press in order, each lighting the channels; the orange plate presses
 *   last, as the third row enters, and the relic (one orange cube) rises over it in a column of light. A party of
 *   three original heroes (a climber, a shield bearer, an archer), traced in 3D, climbs onto the dais's back tier; an
 *   experience bar in the header fills as each row enters, with a flash.
 * - Pointer: a torch; the plate under it glows. Toy: "Raise the relic" presses the rest in order and raises it.
 * - Voxels: nine sandstone plates (the orange one orange), the two tiers and the pillars; spares are rubble at the
 *   pillars' feet. They land unpressed and leave pressed.
 */
import { site } from "@/content/site";
import { ERAS, type Rgb } from "@/theme/eras";
import { clamp01, ss } from "./build";
import type { EraFactory, EraFrame, EraModule, Vox, VoxShape } from "./types";
import { ACC, band, createKit, planPieces, rgbs } from "./voxels";

/** The chunk's marker: the e2e suite checks this module is fetched only when its section is near. */
const MARKER = "pk-era-module:square-enix";

const palette = ERAS["square-enix"];


/** The plates press in this order (cells row by row from the back left): a path that ends on the orange plate. */
export const ORDER = [2, 1, 0, 3, 4, 5, 8, 7, 6];
/** The toy presses a plate every this many seconds (wall clock), then raises the relic over RAISE seconds. */
const STEP = 0.16;
const RAISE = 0.8;
const TOY_END = 9 * STEP + RAISE;

/**
 * Each plate's press (0..1, by cell) at section progress `progress`: the eight press in order from the start of the
 * section, and the orange one at `third`, as the third row enters.
 */
export function platesAt(progress: number, third: number): number[] {
  const out: number[] = [];
  ORDER.forEach((cell, k) => {
    const at = k < 8 ? 0.06 + ((third - 0.13) * k) / 7 : third;
    out[cell] = ss(at - 0.035, at, progress);
  });
  return out;
}

/** The relic's rise (0..1): over the orange plate once it has pressed. */
export const relicAt = (progress: number, third: number) => ss(third, third + 0.1, progress);

/** What the toy adds, `t` wall-clock seconds into it: each plate in order, then the relic. */
const toyPlates = (t: number) => ORDER.map((_, k) => ss(k * STEP, k * STEP + 0.12, t));

const T1: Rgb = [0.36, 0.33, 0.3];
const T2: Rgb = [0.27, 0.25, 0.24];
const STONE: Rgb = [0.5, 0.44, 0.35];
const SAND: Rgb = [0.722, 0.635, 0.478];

const HEAD = /* glsl */ `
uniform float uPlate[9];
uniform float uRelic, uEmber, uLit, uHero;
const vec3 GOLD = vec3(1.0, 0.784, 0.341), SAND = vec3(${SAND}), TEAL = vec3(0.31, 0.82, 0.773), EMB = vec3(1.0, 0.478, 0.239);
float seB(vec3 q, vec3 h){ vec3 d = abs(q) - h; return length(max(d, 0.0)) + min(max(d.x, max(d.y, d.z)), 0.0); }
float seR(vec3 q, float r0, float r1, float h){ vec2 w = vec2(max(sdBox(q.xz, vec2(r1)), -sdBox(q.xz, vec2(r0))), abs(q.y - h) - h); return length(max(w, 0.0)) + min(max(w.x, w.y), 0.0); }
float seC(vec3 p, vec3 a, vec3 b, float r){ vec3 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)) - r; }
float seM;
float seU(float d, float e, float m){ if (e < d) { seM = m; return e; } return d; }
float seS(float a, float b, float k){ float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
float seHero(vec3 h, float k){
  vec3 m = vec3(abs(h.x), h.yz);
  float w = 0.12 + 0.05 * clamp((0.62 - h.y) / 0.24, 0.0, 1.0);
  float d = seB(h - vec3(0.0, 0.6, 0.0), vec3(w, 0.2, 0.08)) - 0.035; seM = 0.0;
  d = seS(d, length(m - vec3(0.15, 0.77, 0.0)) - 0.065, 0.03);
  d = seS(d, seC(m, vec3(0.075, 0.42, 0.0), vec3(0.075, 0.1, 0.01), 0.052), 0.02);
  d = seU(d, seB(m - vec3(0.075, 0.05, 0.03), vec3(0.055, 0.05, 0.085)) - 0.015, 3.0);
  d = seU(d, seB(h - vec3(0.0, 0.47, 0.0), vec3(0.16, 0.025, 0.1)), 2.0);
  d = seU(d, length(h - vec3(0.0, 0.99, 0.0)) - 0.135, 1.0);
  vec3 a0 = vec3(-0.17, 0.76, 0.0), a1 = vec3(0.17, 0.76, 0.0);
  if (k < 0.5) {
    d = seU(d, max(length(h - vec3(0.0, 1.0, -0.02)) - 0.15, -(h.z - 0.06 + (h.y - 0.94) * 0.35)), 0.0);
    d = seS(d, min(seC(h, a0, vec3(-0.38, 0.86, 0.12), 0.04), seC(h, a1, vec3(0.02, 0.88, 0.16), 0.04)), 0.03);
    vec3 b = h - vec3(-0.4, 0.86, 0.14);
    d = seU(d, max(length(vec2(length(b.xy) - 0.33, b.z)) - 0.02, b.x - 0.16), 3.0);
    d = seU(d, seC(h, vec3(0.1, 0.48, -0.12), vec3(-0.04, 0.95, -0.14), 0.05), 3.0);
    d = seU(d, seC(h, vec3(-0.04, 0.95, -0.14), vec3(-0.07, 1.06, -0.15), 0.025), 2.0);
    return d;
  }
  if (k < 1.5) {
    d = seU(d, max(length(h - vec3(0.0, 1.01, 0.0)) - 0.148, -(h.y - 0.93 + h.z * 0.4)), 2.0);
    d = seU(d, seB(h - vec3(0.0, 1.17, -0.02), vec3(0.018, 0.04, 0.13)) - 0.01, 0.0);
    d = seU(d, seB(h - vec3(0.0, 0.62, -0.12), vec3(0.16, 0.25, 0.012)), 0.0);
    d = seS(d, min(seC(h, a0, vec3(-0.22, 0.6, 0.12), 0.042), seC(h, a1, vec3(0.24, 0.66, 0.06), 0.042)), 0.03);
    vec3 sh = h - vec3(-0.22, 0.62, 0.16);
    d = seU(d, max(length(sh.xy) - 0.21, abs(sh.z + 0.03 * (1.0 - length(sh.xy) / 0.21)) - 0.025), 2.0);
    d = seU(d, seC(h, vec3(0.25, 0.0, 0.06), vec3(0.25, 1.55, 0.06), 0.018), 3.0);
    return seU(d, seC(h, vec3(0.25, 1.5, 0.06), vec3(0.25, 1.68, 0.06), 0.035) * 1.0, 2.0);
  }
  d = seU(d, min(length(h - vec3(0.06, 1.13, 0.02)) - 0.06, min(length(h - vec3(-0.06, 1.14, -0.01)) - 0.06, length(h - vec3(0.0, 1.12, -0.08)) - 0.07)), 3.0);
  d = seU(d, seB(h - vec3(0.0, 0.7, -0.14), vec3(0.11, 0.14, 0.06)) - 0.03, 3.0);
  d = seS(d, min(seC(h, a0, vec3(-0.27, 1.12, 0.06), 0.04), seC(h, a1, vec3(0.22, 0.55, 0.08), 0.04)), 0.03);
  d = seU(d, seC(h, vec3(-0.27, 0.96, 0.06), vec3(-0.28, 1.4, 0.06), 0.018), 3.0);
  d = seU(d, seC(h, vec3(-0.42, 1.36, 0.06), vec3(-0.12, 1.42, 0.06), 0.022), 2.0);
  vec3 r = h - vec3(0.17, 0.5, 0.02);
  return seU(d, length(vec2(length(r.yz) - 0.08, r.x)) - 0.022, 2.0);
}
float seD(vec3 q, out float id){
  float hd = 9.0, hm = 0.0; id = 0.0;
  if (uHero > 0.0 && abs(q.z + 1.72) < 0.5 && abs(q.x) < 1.7) {
    float hk = clamp(floor((q.x + 1.6) / 1.1), 0.0, 2.0); vec2 ha = vec2(1.1 * hk - 1.05, -1.72);
    if (pkPresent(ha, uVin, uVout) > 0.5) { hd = seHero(q - vec3(ha.x, 0.12 - 1.8 * (1.0 - uHero), ha.y), hk); hm = seM; }
  }
  if (pkPresent(q.xz, uVin, uVout) < 0.5) { id = 5.0; seM = hm; return min(hd, 0.05); }
  vec3 k = vec3(abs(q.x) - 2.1, q.y, abs(q.z) - 2.1);
  float d = seB(q - vec3(2.68, 0.15, 1.2), vec3(0.17, 0.15, 0.19)), nb = q.x > 0.0 && q.z > 0.0 ? 2.0 : 3.0;
  for (float i = 0.0; i < nb; i++) d = min(d, seB(k - vec3(0.0, 0.17 + 0.34 * i, 0.0), vec3(0.19 - 0.025 * i, 0.17, 0.19 - 0.025 * i)));
  if (d < 0.002) { id = 4.0; return d; }
  vec2 c = clamp(floor(q.xz + 1.5), 0.0, 2.0); float h = 0.06 - 0.035 * uPlate[int(c.y) * 3 + int(c.x)];
  float e = seB(q - vec3(c.x - 1.0, h, c.y - 1.0), vec3(0.43, h, 0.43)), t1 = seR(q, 1.5, 1.9, 0.06), t2 = seR(q, 1.9, 2.3, 0.03);
  id = hd < min(e, min(t1, t2)) ? 5.0 : e < min(t1, t2) ? 1.0 : t1 < t2 ? 2.0 : 3.0;
  seM = hm;
  return min(min(d, min(e, hd)), min(t1, t2));
}
`;

/**
 * Torch-gold light and the torch at the pointer; the grid near the plan carved into channels with glyph ticks, lit in
 * gold outward as the plates press; embers rising round the plan (off at Q1). (No comments in the GLSL: they ship.)
 */
const SEEP = /* glsl */ `
    col += GOLD * 0.085 * seep * exp(-r2 / 55.0) * dark * deco * flr;
    vec2 tq = p - uPtr.xy;
    col += GOLD * 0.14 * exp(-dot(tq, tq) / 2.2) * uPtr.z * seep * dark * deco * flr;
    vec2 gd = abs(fract(p) - 0.5); float dl = min(gd.x, gd.y), al = gd.x < gd.y ? p.y : p.x;
    float near = seep * exp(-r2 / 38.0) * step(2.3, box) * deco * flr * exp(-vd * 0.02);
    float glyph = step(0.55, hash(vec2(floor(al * 4.0), gd.x < gd.y ? floor(p.x) : 40.0 + floor(p.y)))) * aa(abs(fract(al * 4.0) - 0.5) - 0.13, px * 4.0) * aa(dl - 0.1, px);
    float flow = smoothstep(0.0, 0.6, uLit * 8.0 - r + 2.0);
    pkPaint(GROUND * 0.4, aa(dl - 0.034, px) * near * 0.9);
    pkPaint(mix(TEAL * 0.55, GOLD, flow), (aa(dl - 0.012, px) * flow * 0.8 + glyph * (0.35 + 0.35 * flow)) * near);
    for (float i = 0.0; i < uEmber; i++) {
      vec2 g = (fc + vec2(sin(uTime * 0.6 + i * 2.0) * 14.0, -uTime * (26.0 + 16.0 * i)) * uPx) / ((34.0 + 20.0 * i) * uPx), id = floor(g);
      float h = hash(id + i * 9.0 + 4.0);
      col += EMB * step(0.84, h) * smoothstep(0.06, 0.0, length(fract(g) - 0.5 - (vec2(hash(id + 2.3), hash(id + 5.1)) - 0.5) * 0.6)) * (0.6 + 0.4 * sin(uTime * 3.0 + h * 30.0)) * seep * exp(-dot(sv, sv) * 4.0) * deco * dark * (1.0 - under);
    }
`;

/**
 * The dais, sphere-traced as boxes: the plates (sandstone with a carved glyph that lights teal once pressed, the orange
 * one orange), the two tiers with glyph ticks, and the pillars in three blocks. The plate under the pointer glows.
 */
const OBJECT = /* glsl */ `
    vec3 i0 = (vec3(-2.32, 0.0, -2.32) - uCam) / rd, i1 = (vec3(2.82, 1.8, 2.32) - uCam) / rd, l3 = min(i0, i1), h3 = max(i0, i1);
    float tt = max(max(l3.x, max(l3.y, l3.z)), 0.0), tF = min(h3.x, min(h3.y, h3.z)), id = 0.0, hit = 0.0, i2, tl = (0.125 - uCam.y) / rd.y;
    vec2 sa = (uCam + rd * tt).xz, sb = (uCam + rd * tl).xz;
    if (sdSeg(vec2(2.1), abs(sa), abs(sb)) > 0.45 && min(sdSeg(sa, vec2(-1.7, -1.72), vec2(1.7, -1.72)), min(sdSeg(sb, vec2(-1.7, -1.72), vec2(1.7, -1.72)), sdSeg(0.5 * (sa + sb), vec2(-1.7, -1.72), vec2(1.7, -1.72)))) > 1.0 && sdSeg(vec2(2.68, 1.2), sa, sb) > 0.4) tt = max(tt, tl);
    for (int i = 0; i < 72; i++) {
      if (rest < 0.0005 || tt > tF) break;
      float d = seD(uCam + rd * tt, id);
      if (d < 0.0015) { hit = 1.0; break; }
      tt += clamp(d, 0.004, 0.09);
    }
    if (hit > 0.5) {
      vec3 hq = uCam + rd * tt; vec2 hp = hq.xz; float hmt = seM;
      const vec2 e = vec2(0.0015, -0.0015);
      vec3 n = normalize(e.xyy * seD(hq + e.xyy, i2) + e.yyx * seD(hq + e.yyx, i2) + e.yxy * seD(hq + e.yxy, i2) + e.xxx * seD(hq + e.xxx, i2));
      zHit = tt * dot(rd, uF);
      vec2 hc = floor(hp + 1.5), hf = fract(hp + 1.5) - 0.5;
      float pl = step(id, 1.5), acc = pl * step(hc.x, 0.5) * step(1.5, hc.y), hm = max(abs(hf.x), abs(hf.y));
      float pr = pl > 0.5 ? uPlate[int(hc.y) * 3 + int(hc.x)] : 0.0;
      vec3 mat = id < 1.5 ? mix(SAND, ACC, acc) : id < 2.5 ? vec3(${T1}) : id < 3.5 ? vec3(${T2}) : vec3(${STONE});
      vec3 c = mat;
      if (id > 4.5) {
        float hk = clamp(floor((hp.x + 1.6) / 1.1), 0.0, 2.0);
        vec3 hl = hq - vec3(1.1 * hk - 1.05, 0.12 - 1.8 * (1.0 - uHero), -1.72);
        c = hmt < 0.5 ? (hk < 0.5 ? vec3(0.25, 0.55, 0.3) : hk < 1.5 ? vec3(0.66, 0.17, 0.14) : vec3(0.13, 0.46, 0.56)) : hmt < 1.5 ? vec3(0.97, 0.76, 0.6) : hmt < 2.5 ? (hk < 1.5 && hl.y > 0.9 || hl.y < 0.55 && hl.y > 0.44 ? GOLD : vec3(0.74, 0.76, 0.8)) : (hk > 1.5 && hl.y > 1.05 ? vec3(0.96, 0.8, 0.36) : vec3(0.4, 0.25, 0.15));
        c *= hmt > 0.5 && hmt < 1.5 ? 1.0 - 0.9 * step(length(vec2(abs(hl.x) - 0.048, hl.y - 0.985)), 0.02) * step(0.0, hl.z) : 1.0;
        c = c * (0.42 + 0.58 * max(dot(n, normalize(vec3(-0.5, 0.8, 0.45))), 0.0) + 0.1 * n.y) + mix(TEAL * 0.6, GOLD, step(0.0, n.x)) * pow(1.0 - abs(dot(n, rd)), 2.0) * 0.8;
      } else if (n.y > 0.7) {
        float gs = hash(hc + 7.0), ax = abs(hf.x), ay = hf.y;
        float gl = gs < 0.5 ? min(ax, abs(ay + ax * 1.2 - 0.05)) + step(0.24, max(ax, abs(ay))) : min(abs(ax + abs(ay) - 0.2), abs(hm - 0.07));
        c = mix(c, mix(mat * 0.45, TEAL * 1.15, pr), aa(gl - 0.024, px) * pl * (1.0 - acc));
        c *= 1.0 - 0.22 * pr * pl;
        c = mix(c, ACC * 0.55, aa(abs(length(hf) - 0.2) - 0.02, px) * acc);
        vec2 pk = floor(uPtr.xy + 1.5);
        c += GOLD * 0.3 * uPtr.z * pl * step(abs(pk.x - hc.x) + abs(pk.y - hc.y), 0.1);
        c *= 1.0 - 0.3 * step(3.5, id);
      } else {
        c *= abs(n.x) > abs(n.z) ? 0.63 : 0.42;
        c *= 1.0 - 0.35 * aa(abs(fract(hq.y / 0.34 + 0.5) - 0.5) * 0.34 - 0.006, px) * step(3.5, id);
      }
      c += GOLD * 0.06 * max(n.y, 0.0);
      col = mix(col, c, deco);
    }
`;

/**
 * A flame on each pillar (lower on the broken one), flickering; the relic, one orange cube resting on the orange plate,
 * then rising over it in a column of light.
 */
const ALIVE = /* glsl */ `
    for (int i = 0; i < 4; i++) {
      vec3 fp = vec3(i < 2 ? -2.1 : 2.1, i == 3 ? 0.78 : 1.12, mod(float(i), 2.0) < 0.5 ? -2.1 : 2.1) - uCam;
      float tf = dot(fp, rd);
      vec3 v = fp - rd * tf; v.y *= 0.55;
      float fl = 0.8 + 0.2 * sin(uTime * 11.0 + float(i) * 2.0) * sin(uTime * 7.3 + float(i));
      float fd = dot(v, v) / (fl * fl), on = step(tf * dot(rd, uF), zHit + 0.4) * pkPresent(fp.xz + uCam.xz, uVin, uVout) * alive;
      col += (mix(EMB, vec3(1.0, 0.92, 0.7), exp(-fd / 0.0012)) * exp(-fd / 0.006) * 1.3 + GOLD * exp(-fd / 0.12) * 0.12) * on * deco;
    }
    float rp = pkPresent(vec2(-1.0, 1.0), uVin, uVout), rl = uRelic * rp;
    if (rp > 0.5) {
      float yR = 0.26 - 0.07 * uPlate[6] + 0.8 * uRelic + 0.03 * sin(uTime * 1.6) * uRelic;
      vec2 o2 = uCam.xz - vec2(-1.0, 1.0);
      float tb = -dot(o2, rd.xz) / dot(rd.xz, rd.xz), db = dot(o2 + rd.xz * tb, o2 + rd.xz * tb), yb = uCam.y + rd.y * tb;
      col += (GOLD * exp(-db / 0.05) * 0.5 + vec3(1.0, 0.95, 0.8) * exp(-db / 0.004) * 0.6) * smoothstep(0.0, 0.2, yb) * (1.0 - smoothstep(yR, yR + 2.6, yb)) * step(0.0, tb) * rl * deco;
      vec3 ro = uCam - vec3(-1.0, yR, 1.0), rv = rd;
      vec3 t0 = (-0.14 - ro) / rv, t1 = (0.14 - ro) / rv, tn = min(t0, t1), tx = max(t0, t1);
      float tN = max(max(tn.x, tn.y), tn.z), tX = min(min(tx.x, tx.y), tx.z);
      if (tN < tX && tN > 0.0 && tN * dot(rd, uF) < zHit) {
        vec3 an = abs(ro + rv * tN);
        col = mix(col, ACC * (an.y > max(an.x, an.z) - 1e-3 ? 1.0 : an.x > an.z ? 0.63 : 0.42) + 0.12 * uRelic, deco);
        zHit = tN * dot(rd, uF);
      }
    }
`;

/**
 * Its object as voxels, cut from its real parts and filling the pool exactly, so every cube that lands is a piece of the
 * dais and every cube that leaves was one: nine plates (slabs; landing up, leaving pressed), the two tiers in slabs,
 * the pillars in blocks (three, and two on the broken one), the broken pillar's fallen block, and the relic (on its
 * plate as it lands, raised as it leaves). 216 body pieces from 900 px up, 54 below.
 */
export function squareEnixVoxels(narrow: boolean): { inn: Vox[]; out: Vox[] } {
  const kit = createKit(narrow, 2016);
  const fly = rgbs(palette.flight);
  const piece = (part: string, k: VoxShape, x: number, y: number, z: number, sx: number, sy: number, sz: number, c: Rgb): Vox => ({ p: [x, y, z], s: [sx, sy, sz], c, f: kit.pick(fly), part, k });
  const tier = (part: string, y: number, c: Rgb) => (x0: number, x1: number, z0: number, z1: number) => piece(part, "slab", (x0 + x1) / 2, y, (z0 + z1) / 2, x1 - x0, 2 * y, z1 - z0, c);
  const len = narrow ? 1 : 0.25;
  const parts = [...band(1.5, 1.9, len, narrow ? 1 : 2, tier("tier 1", 0.06, T1)), ...band(1.9, 2.3, len, 1, tier("tier 2", 0.03, T2))];
  for (const x of [-2.1, 2.1])
    for (const z of [-2.1, 2.1])
      for (let k = 0; k < (x > 0 && z > 0 ? 2 : 3); k++) parts.push(piece("pillar", "box", x, 0.17 + 0.34 * k, z, 0.38 - 0.05 * k, 0.34, 0.38 - 0.05 * k, STONE));
  const n = narrow ? 1 : 2;
  for (let i = 0; i < 2; i++) for (let j = 0; j < n; j++) parts.push(piece("fallen block", "box", 2.68 + (i - 0.5) * 0.17, 0.15, 1.2 + ((j + 0.5) / n - 0.5) * 0.38, 0.17, 0.3, 0.38 / n, STONE));
  const relic = (y: number) => piece("relic", "box", -1, y, 1, 0.28, 0.28, 0.28, ACC);
  const plates = (press: number) => planPieces(kit, 0.86, 0.12 - 0.07 * press, 0.06 - 0.035 * press, () => SAND, fly).map((v) => ({ ...v, part: "plate" }));
  return { inn: [...plates(0), ...parts, relic(0.26)], out: [...plates(1), ...parts, relic(0.99)] };
}

export const createEra: EraFactory = () => {
  performance.mark(MARKER);
  const copy = site.work.eras.stage.quest;
  const section = document.getElementById("era-square-enix");
  let plates = new Array<number>(9).fill(0);
  let relic = 0;
  let lit = 0;
  let embers = 0;
  let heroes = 0;
  /** The toy: wall-clock seconds into it (it runs back when reset), and whether it is raised. */
  // The toy may have been pressed before this module arrived: start from the button's state.
  let raised = document.getElementById("toy-square-enix")?.dataset.state === "raised";
  let toyT = raised ? TOY_END : 0;
  let rows = 0;
  let level = 3;

  const era: EraModule = {
    id: "square-enix",
    pose: { yaw: -22, pitch: 40, zoom: 0.94, tz: 0 },
    glsl: { head: HEAD, seep: SEEP, object: OBJECT, alive: ALIVE, take: "step(box, 1.5) * pkPresent(p, uVin, uVout)", accGlow: "1.0 - rest * 0.6" },
    uniforms: ["uPlate", "uRelic", "uEmber", "uLit", "uHero"],
    update(f: EraFrame) {
      let third = 0.6;
      rows = 3;
      if (section && !f.still) {
        const top = section.getBoundingClientRect().top;
        const h = section.offsetHeight;
        const list = section.querySelectorAll(".pk-row");
        const last = list[Math.min(2, list.length - 1)];
        if (last) third = clamp01(Math.max(0.25, (last.getBoundingClientRect().top - top - innerHeight / 2) / h));
        rows = [...list].filter((r) => r.getBoundingClientRect().top < innerHeight).length;
      }
      const end = raised ? TOY_END : 0;
      const before = toyT;
      toyT = f.still ? end : toyT + Math.sign(end - toyT) * Math.min(Math.abs(end - toyT), f.real * (raised ? 1 : 3));
      const byToy = toyPlates(toyT);
      const progress = f.still ? 1 : f.progress;
      plates = platesAt(progress, third).map((v, cell) => Math.max(v, byToy[ORDER.indexOf(cell)]));
      relic = Math.max(relicAt(progress, third), ss(9 * STEP, TOY_END, toyT));
      lit = plates.reduce((a, b) => a + b, 0) / 9;
      embers = f.quality === 2 && !f.still ? 2 : 0;
      // The party climbs up onto the dais once it is built, and is gone before it breaks up.
      heroes = ss(0.15, 0.85, f.stages[2]);
      level = 3 + rows + (raised ? 1 : 0);
      return (f.w > 0.002 && !f.still && f.quality > 0) || before !== toyT;
    },
    upload(gl, at) {
      gl.uniform1fv(at.uPlate, plates);
      gl.uniform1f(at.uRelic, relic);
      gl.uniform1f(at.uEmber, embers);
      gl.uniform1f(at.uLit, lit);
      gl.uniform1f(at.uHero, heroes);
    },
    voxels: squareEnixVoxels,
    toy(action) {
      raised = action === "raise";
    },
    debug: () => ({ plates, relic, raised, rows, heroes }),
    props() {
      // The experience bar sits along the header's bottom edge: it never covers the page.
      const xp = document.createElement("div");
      xp.className = "pk-xp";
      xp.setAttribute("aria-hidden", "true");
      xp.innerHTML = `<i></i><p class="shell label-mono">${copy.up}</p>`;
      document.querySelector(".pk-header")?.append(xp);
      const fill = xp.firstElementChild as HTMLElement;
      let shown = -1;
      return {
        place(_cam, _view, f, alpha) {
          const s3 = f.stages[2];
          fill.style.width = `${(((rows + (raised ? 1 : 0)) / 4) * 100).toFixed(1)}%`;
          if (shown >= 0 && level > shown && !f.still) {
            xp.removeAttribute("data-up");
            void xp.offsetWidth;
            xp.setAttribute("data-up", "");
          }
          shown = level;
          xp.style.opacity = (alpha * s3).toFixed(3);
        },
        hide() {
          xp.style.opacity = "0";
          shown = -1;
        },
        dispose: () => xp.remove(),
      };
    },
  };
  return era;
};
