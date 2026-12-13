/**
 * 01 Undrd: the machine shop (spec #28, 4.4; #35). Loaded by the director when its section is near.
 *
 * - Seep: coolant-cyan light; grid lines near the part become toolpaths, dashes running along them; the pointer is
 *   a jog crosshair along the grid.
 * - Object: a stock outline draws itself round the plan, the block lands in it as voxels, cell by cell, and scrolling
 *   through the section machines it in eight passes, leaving nine bosses (the cube's bottom layer) and the rim: four
 *   rings from the outside in, then the four streets between the bosses. Each pass is cut where the tool has been, so
 *   the removal follows it. A heightfield marched in nine steps with a five-step refine.
 * - Alive: the tool, in 3D in the scene's depth: a spindle head, its nose and flange, a holder, a collet nut and a
 *   fluted end mill, spinning, with a coolant nozzle. It drops in, rides the current pass down in the pocket (the
 *   stock's walls in front of it hide its foot, and it hides what is behind it, cubes included), and throws chips from
 *   the cut point (small cubes on the era's own buffer, off at Q1 and under reduced motion). A live G-code tag.
 * - Toy: feed hold stops the spindle (it lifts a little, the chips stop) and the shop goes amber.
 * - Voxels: nine steel bosses (the orange one orange), the rim, the stock round them and the streets between them, each
 *   piece in one floor cell or gated with its band (`at`, as `undrdGate` in the shader); it leaves milled, the bosses
 *   and the rim only: the rest went as chips.
 */
import { site } from "@/content/site";
import { ERAS } from "@/theme/eras";
import { createTag } from "@/components/eras/props/tag";
import { ss } from "./build";
import { project } from "./camera";
import type { EraFactory, EraFrame, EraModule, V3, Vox } from "./types";
import { band, createKit, type Footprint, inCells, planPieces, rgbs, STRIDE, strip } from "./voxels";

/** The chunk's marker: the e2e suite checks this module is fetched only when its section is near. */
const MARKER = "pk-era-module:undrd";

const palette = ERAS.undrd;
const v3 = (c: readonly number[]) => `vec3(${c.map((x) => x.toFixed(4)).join(", ")})`;
/** Feed hold: the shop goes amber. */
const AMBER_HEX = "#f5b841";
const AMBER = [0.96, 0.72, 0.25];
const TAU = Math.PI * 2;

/** The block: its height, the rim's inner edge, the bosses' outer edge, and each ring pass's width. */
export const BLOCK = { h: 0.36, rim: 2.2, boss: 1.41, ring: 0.1975, street: 0.09 } as const;
/** The passes: four rings from the outside in, then the four streets. */
export const PASSES = 8;
/** The end mill's radius: it cuts a slot one ring wide. */
export const TOOL_R = 0.095;

/**
 * Where the tool is at cut depth `cut` (0..1 over the section), `back` of a pass behind the cut's front (its stroke
 * while it waits), as floor (x, z); and which pass it is on and how far along (0..1).
 */
export function toolAt(cut: number, back = 0): { x: number; z: number; pass: number; along: number } {
  const c = Math.min(1, Math.max(0, cut)) * PASSES;
  const pass = Math.min(PASSES - 1, Math.floor(c));
  const along = Math.max(0, c - pass - back);
  if (pass < 4) {
    const b = BLOCK.rim - (pass + 0.5) * BLOCK.ring;
    const a = (along - 0.625) * TAU;
    const k = b / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
    return { x: Math.cos(a) * k, z: Math.sin(a) * k, pass, along };
  }
  const u = (along - 0.5) * 2 * BLOCK.boss;
  const [x, z] = [[u, -0.5], [0.5, u], [-u, 0.5], [-0.5, -u]][pass - 4];
  return { x, z, pass, along };
}

/**
 * The stock at (x, z) (the TypeScript twin of `undrdH`): which pass cuts it (-1 for a boss or the rim, -2 off the
 * block), where along that pass, and the point whose floor cell gates it (a band's sliver goes with the band, a street
 * with its line).
 */
export function stockAt(x: number, z: number): { pass: number; along: number; gate: [number, number] } {
  const b = Math.max(Math.abs(x), Math.abs(z));
  const ax = Math.abs(x);
  const az = Math.abs(z);
  const g: [number, number] = [x, z];
  if (b > 2.5) return { pass: -2, along: 0, gate: g };
  if (b > BLOCK.rim) return { pass: -1, along: 0, gate: g };
  if (b > BLOCK.boss) {
    if (az > BLOCK.boss) {
      if (az < 1.5) g[1] = Math.sign(z) * 1.51;
    } else if (ax < 1.5) g[0] = Math.sign(x) * 1.51;
    const along = (((Math.atan2(z, x) / TAU + 0.625) % 1) + 1) % 1;
    return { pass: Math.min(3, Math.floor((BLOCK.rim - b) / BLOCK.ring)), along, gate: g };
  }
  if (Math.abs(az - 0.5) < BLOCK.street) {
    g[1] = Math.sign(z) * 0.5;
    return { pass: z < 0 ? 4 : 6, along: (z < 0 ? x : -x) / (2 * BLOCK.boss) + 0.5, gate: g };
  }
  if (Math.abs(ax - 0.5) < BLOCK.street) {
    g[0] = Math.sign(x) * 0.5;
    return { pass: x > 0 ? 5 : 7, along: (x > 0 ? z : -z) / (2 * BLOCK.boss) + 0.5, gate: g };
  }
  return { pass: -1, along: 0, gate: g };
}

/** The stock's height at (x, z) once cut to `cut`, with the tool at `tool` (the twin of the shader's removal rule). */
export function heightAt(x: number, z: number, cut: number, tool = toolAt(cut)): number {
  const s = stockAt(x, z);
  if (s.pass === -2) return 0;
  if (s.pass < 0) return BLOCK.h;
  const c = Math.min(1, Math.max(0, cut)) * PASSES;
  const k = Math.floor(c);
  const gone = s.pass < k || (s.pass === k && (s.along < c - k || Math.hypot(x - tool.x, z - tool.z) < TOOL_R + 0.005));
  return gone ? 0 : BLOCK.h;
}

/** Overshoot as the tool drops in. */
const back = (x: number) => {
  const t = Math.min(1, Math.max(0, x)) - 1;
  return 1 + 2.70158 * t * t * t + 1.70158 * t * t;
};

/** The still frame (reduced motion): the block machined this far, the tool parked in its pass. */
const STILL_CUT = 0.62;
/** Chips: how many fly at once, from 900 px up and below. */
export const CHIPS = { wide: 28, narrow: 10 } as const;

const HEAD = /* glsl */ `
uniform float uRun, uHeld, uSpin;
uniform vec2 uPass;
uniform vec4 uTool;
const vec3 CYAN = ${v3(palette.glow)}, AMBER = ${v3(AMBER)};
vec3 undrdCool(){ return mix(CYAN, AMBER, uHeld); }
float undrdH(vec2 p, float hS, out float pass, out float boss){
  float b = max(abs(p.x), abs(p.y)), s = 0.0; vec2 a = abs(p), g = p; pass = -1.0; boss = 0.0;
  if (b > 2.5) return 0.0;
  if (b > 2.2) {}
  else if (b > 1.41) { pass = min(floor((2.2 - b) / 0.1975), 3.0); s = fract(atan(p.y, p.x) / TAU + 0.625); if (a.y > 1.41) { if (a.y < 1.5) g.y = sign(p.y) * 1.51; } else if (a.x < 1.5) g.x = sign(p.x) * 1.51; }
  else if (abs(a.y - 0.5) < 0.09) { pass = p.y < 0.0 ? 4.0 : 6.0; s = (p.y < 0.0 ? p.x : -p.x) / 2.82 + 0.5; g.y = sign(p.y) * 0.5; }
  else if (abs(a.x - 0.5) < 0.09) { pass = p.x > 0.0 ? 5.0 : 7.0; s = (p.x > 0.0 ? p.y : -p.y) / 2.82 + 0.5; g.x = sign(p.x) * 0.5; }
  else boss = 1.0;
  if (pkPresent(g, uVin, uVout) < 0.5) return 0.0;
  if (pass >= 0.0 && (pass < uPass.x || (pass == uPass.x && (s < uPass.y || length(p - uTool.xy) < ${TOOL_R + 0.005})))) return 0.0;
  return hS;
}
float udCyl(vec3 q, float r, float y0, float y1){ vec2 d = vec2(length(q.xz) - r, abs(q.y - 0.5 * (y0 + y1)) - 0.5 * (y1 - y0)); return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)); }
float udTool(vec3 q, out float id){
  float a = atan(q.z, q.x) + uSpin, fl = 0.5 + 0.5 * cos(2.0 * (a - q.y * 16.0));
  float d = udCyl(q, 0.09 - 0.022 * smoothstep(0.55, 1.0, fl) * step(q.y, 0.36) - 0.012 * step(0.36, q.y), 0.0, 0.52) * 0.8; id = 0.0;
  float e = udCyl(q, 0.135 - 0.025 * smoothstep(0.58, 0.52, q.y), 0.52, 0.63); if (e < d) { d = e; id = 1.0; }
  e = udCyl(q, 0.11 + 0.05 * (q.y - 0.63) / 0.17, 0.63, 0.8); if (e < d) { d = e; id = 2.0; }
  e = udCyl(q, 0.2 - 0.025 * step(abs(q.y - 0.84), 0.012), 0.8, 0.88); if (e < d) { d = e; id = 3.0; }
  e = udCyl(q, 0.21, 0.88, 1.05); if (e < d) { d = e; id = 4.0; }
  e = udCyl(q, 0.22 + 0.018 * step(0.5, fract(q.y * 11.0)) * step(1.7, q.y) * step(q.y, 2.45), 1.05, 2.7) * 0.9; if (e < d) { d = e; id = 5.0; }
  vec3 hb = abs(q - vec3(0.12, 2.6, -0.25)) - vec3(0.24, 1.4, 0.05); e = length(max(hb, 0.0)) + min(max(hb.x, max(hb.y, hb.z)), 0.0) - 0.02; if (e < d) { d = e; id = 7.0; }
  vec3 na = q - vec3(0.24, 1.0, 0.14), nb = vec3(-0.16, -0.62, -0.09); e = length(na - nb * clamp(dot(na, nb) / dot(nb, nb), 0.0, 1.0)) - 0.018; if (e < d) { d = e; id = 6.0; }
  return d;
}
`;

const SEEP = /* glsl */ `
    vec3 cool = undrdCool();
    col += cool * 0.075 * seep * exp(-r2 / 60.0) * dark * deco * flr;
    float hx = hash(vec2(floor(q.x), 7.0)), hz = hash(vec2(3.0, floor(q.y)));
    float dX = step(0.5, fract(q.y * 0.5 - uRun * (0.2 + hx * 0.4) + hx * 9.0)), dZ = step(0.5, fract(q.x * 0.5 + uRun * (0.2 + hz * 0.4) + hz * 9.0));
    float tr = (lineX * dX * smoothstep(hx * 0.8, hx * 0.8 + 0.2, seep) + lineZ * dZ * smoothstep(hz * 0.8, hz * 0.8 + 0.2, seep)) * exp(-r2 / 80.0) * thin;
    col = mix(col, cool, tr * 0.85 * deco * flr * (1.0 - rest * step(box, 2.5)));
    vec2 jp = abs(p - uPtr.xy) / vec2(fwidth(p.x), fwidth(p.y));
    float jog = (1.0 - min(jp.x, 1.0)) * exp(-abs(p.y - uPtr.y) * 0.4) + (1.0 - min(jp.y, 1.0)) * exp(-abs(p.x - uPtr.x) * 0.4);
    col = mix(col, cool, jog * 0.5 * seep * uPtr.z * deco * flr);
    float ang = fract(atan(p.y, p.x) / TAU + 0.625);
    col = mix(col, cool, aa(abs(sdBox(p, vec2(2.5))) - px, px) * step(ang, smoothstep(0.2, 0.5, uW)) * (1.0 - rest) * 0.8 * deco * flr);
`;

/**
 * The block, as a heightfield: tops (a boss's steel, or the stock with its rim line), walls in two of the cube's tones,
 * and the pocket floor with the rings and streets already cut and the pass being cut lit.
 */
const OBJECT = /* glsl */ `
    vec3 cool = undrdCool();
    float hS = 0.36 * step(0.0005, rest);
    vec2 pt = pkPlaneAt(rf, max(hS, 0.001));
    if (hS > 0.002 && (max(abs(pt.x), abs(pt.y)) < 2.95 || box < 2.6)) {
      float pass = -1.0, boss = 0.0, hy = -1.0, yPrev = hS; vec2 hp = p;
      for (int i = 0; i < 9; i++) {
        float y = hS * (1.0 - float(i) / 8.0); vec2 pp = pkPlaneAt(rf, y);
        float gg, bb; float h = undrdH(pp, hS, gg, bb);
        if (h >= y - 1e-4) {
          float a = yPrev, b = y; pass = gg; boss = bb; hp = pp;
          if (i > 0 && h > 0.0) for (int k = 0; k < 5; k++) {
            float mid = 0.5 * (a + b); vec2 pm = pkPlaneAt(rf, mid); float g2, b2;
            if (undrdH(pm, hS, g2, b2) >= mid - 1e-4) { b = mid; hp = pm; pass = g2; boss = b2; } else a = mid;
          }
          hy = h > 0.0 ? b : 0.0;
          break;
        }
        yPrev = y;
      }
      float hb = max(abs(hp.x), abs(hp.y));
      if (hy >= 0.0 && hb < 2.5) {
        if (hy > 1e-3) zHit = dot(vec3(hp.x, hy, hp.y) - uCam, uF);
        vec2 hf = fract(hp + 1.5) - 0.5; vec2 hc = floor(hp + 1.5);
        float hAcc = step(hc.x, 0.5) * step(1.5, hc.y) * step(hb, 1.5);
        vec3 metal = mix(vec3(0.60, 0.61, 0.62), ACC, hAcc);
        vec3 c; float a = 1.0;
        if (hy > hS - 1e-3) {
          if (boss > 0.5) { float hm = 0.5 - max(abs(hf.x), abs(hf.y)); c = metal * (0.84 + 0.16 * smoothstep(0.09, 0.16, hm)) + 0.025 * sin(dot(hp, vec2(70.0, 40.0))); }
          else { c = vec3(0.105, 0.125, 0.135) + 0.012 * sin(hp.x * 60.0); c += cool * 0.5 * (1.0 - smoothstep(0.0, px * 2.0, abs(hb - 2.5))) + INK * 0.14 * (1.0 - smoothstep(0.0, px * 2.0, abs(hb - 2.2))); }
        } else if (hy > 1e-3) {
          float xw = boss > 0.5 ? step(abs(hf.y), abs(hf.x)) : step(abs(hp.y), abs(hp.x));
          c = (boss > 0.5 ? metal : vec3(0.19, 0.22, 0.235)) * mix(0.39, 0.63, xw) * (0.62 + 0.38 * hy / hS);
          c += cool * 0.35 * exp(-dot(hp - uTool.xy, hp - uTool.xy) / 0.03) * uTool.z;
        } else if (hb < 2.2 && pass >= 0.0) {
          float edge = abs(fract((2.2 - hb) / 0.1975 + 0.5) - 0.5) * 0.1975 + step(hb, 1.41);
          c = mix(vec3(0.022, 0.04, 0.045), cool, 0.3 * (1.0 - smoothstep(px * 0.8, px * 2.2, edge)) + 0.16 * step(abs(pass - uPass.x), 0.1));
          c += 0.015 * sin(atan(hp.y, hp.x) * 220.0) * step(1.41, hb);
          a = 0.92;
        } else a = 0.0;
        col = mix(col, c, a * deco);
      }
    }
`;

/**
 * The tool, sphere-traced in its own bounding cylinder and drawn only where it is nearer than the stock (`zHit`), which
 * it then takes, so the cubes are tested against it too; the hot spot where it cuts.
 */
const ALIVE = /* glsl */ `
    vec3 cool = undrdCool();
    vec2 td = p - uTool.xy; float tdd = dot(td, td);
    col += cool * exp(-tdd / 0.7) * 0.22 * uTool.z * dark * deco * flr;
    float ty = 0.004 + max(1.0 - uTool.z, 0.0) * 3.2 + 0.14 * uHeld;
    vec3 ro = uCam - vec3(uTool.x, ty, uTool.y);
    float qa = dot(rd.xz, rd.xz), qb = dot(ro.xz, rd.xz), qc = dot(ro.xz, ro.xz) - 0.25, qd = qb * qb - qa * qc;
    if (uTool.w > 0.5 && uTool.z > 0.01 && qd > 0.0) {
      float t0 = max((-qb - sqrt(qd)) / qa, 0.0), t1 = (-qb + sqrt(qd)) / qa, tt = t0, id = 0.0, hit = 0.0, i2;
      for (int i = 0; i < 56; i++) {
        if (tt > t1) break;
        vec3 qp = ro + rd * tt;
        float d = qp.y < -0.01 || qp.y > 4.0 ? 0.08 : udTool(qp, id);
        if (d < 0.0012) { hit = 1.0; break; }
        tt += max(d, 0.002);
      }
      float zt = tt * dot(rd, uF);
      if (hit > 0.5 && zt < zHit) {
        vec3 hq = ro + rd * tt; const vec2 e = vec2(0.0015, -0.0015);
        vec3 n = normalize(e.xyy * udTool(hq + e.xyy, i2) + e.yyx * udTool(hq + e.yyx, i2) + e.yxy * udTool(hq + e.yxy, i2) + e.xxx * udTool(hq + e.xxx, i2));
        float ag = atan(hq.z, hq.x) + uSpin;
        vec3 base = id < 0.5 ? vec3(0.7, 0.72, 0.74) : id < 2.5 ? vec3(0.58, 0.6, 0.62) : id < 3.5 ? vec3(0.3, 0.32, 0.34) : id < 4.5 ? vec3(0.44, 0.46, 0.48) : id < 5.5 ? vec3(0.2, 0.22, 0.24) : id < 6.5 ? cool : vec3(0.13, 0.15, 0.16);
        if (id < 0.5) base *= 0.55 + 0.45 * smoothstep(0.35, 0.8, 0.5 + 0.5 * cos(2.0 * (ag - hq.y * 13.0)));
        if (id > 0.5 && id < 1.5) base *= 0.8 + 0.2 * step(0.5, fract(ag * 3.0));
        float tone = n.y > 0.6 ? 0.92 : n.y < -0.6 ? 0.3 : mix(0.39, 0.63, 0.5 - 0.5 * dot(normalize(n.xz + 1e-4), normalize(uR.xz)));
        vec3 c = base * (tone + 0.06) + base * pow(1.0 - abs(dot(n, rd)), 3.0) * 0.5;
        c += vec3(1.0) * pow(max(dot(reflect(rd, n), normalize(vec3(-0.4, 0.8, 0.3))), 0.0), 28.0) * (id < 4.5 ? 0.6 : 0.2);
        if (id > 4.5 && id < 5.5) {
          c += INK * 0.12 * step(0.5, fract(hq.y * 11.0)) * step(1.7, hq.y) * step(hq.y, 2.45) * max(n.y, 0.3);
          c = mix(c, mix(ACC, AMBER, uHeld) * 1.2, step(abs(hq.y - 1.4), 0.03));
        }
        c += cool * exp(-hq.y * 8.0) * 0.6 * (1.0 - uHeld) * step(id, 0.5);
        col = mix(col, c, deco);
        zHit = zt;
      }
    }
`;

/**
 * Its object as voxels. The plan's pieces are the bosses; the body is the rim, the stock round the bosses (two pieces
 * across, gated with its band) and the streets between them (gated on their lines), each about `len` long.
 */
export function undrdVoxels(narrow: boolean): { inn: Vox[]; out: Vox[] } {
  const kit = createKit(narrow, 2025);
  const fly = rgbs(palette.flight);
  const steel: Footprint = (x0, x1, z0, z1) => ({
    p: [(x0 + x1) / 2, BLOCK.h / 2, (z0 + z1) / 2],
    s: [x1 - x0, BLOCK.h, z1 - z0],
    c: [0.15, 0.175, 0.19],
    f: kit.pick(fly),
    part: "stock",
    k: "box",
  });
  const len = narrow ? 1 : 0.3;
  const { rim: R, boss: B, street: w } = BLOCK;
  const rim = inCells(band(R, 2.5, len, 1, steel)).map((v) => ({ ...v, part: "rim", c: [0.105, 0.125, 0.135] as V3 }));
  const stock = band(B, R, len, narrow ? 1 : 2, steel, 1.85);
  const streets = [-0.5, 0.5].flatMap((sg) => [
    ...strip(-B, B, sg - w, sg + w, len, 1, true, steel, (u) => [u, sg]),
    ...[[-B, -0.5 - w], [-0.5 + w, 0.5 - w], [0.5 + w, B]].flatMap(([a, b]) => strip(a, b, sg - w, sg + w, len, 1, false, steel, (u) => [sg, u])),
  ]);
  const bosses = planPieces(kit, 0.82, BLOCK.h, BLOCK.h / 2, () => [0.6, 0.61, 0.62], fly).map((v) => ({ ...v, part: "boss", k: "box" as const }));
  return { inn: [...bosses, ...rim, ...stock, ...streets], out: [...bosses, ...rim] };
}

interface Chip {
  p: V3;
  v: V3;
  s: number;
  t: number;
  life: number;
  hot: number;
  seed: number[];
}

export const createEra: EraFactory = () => {
  performance.mark(MARKER);
  const gcode = site.work.eras.stage.gcode;
  // The toy may have been pressed before this module arrived: start from the button's state.
  let hold = document.getElementById("toy-undrd")?.getAttribute("aria-pressed") === "true";
  let run = 0;
  let spin = 0;
  let cut = STILL_CUT;
  let lastCut = -1;
  let tool = toolAt(cut);
  let toolOn = 0;
  let chipsOn = false;
  let narrow = false;
  let chips: Chip[] = [];
  let thrown = 0;
  let owed = 0;
  const data = new Float32Array(CHIPS.wide * STRIDE);
  /**
   * The tool as rigid parts, for a tool mesh (models: part 0 static, 1 the head and holder riding the pass, 2 the
   * spinning nut and end mill): until one is loaded the shader traces the tool itself (`uTool.w`).
   */
  const pose = new Float32Array(48);
  let traced = true;
  const toolY = () => 0.004 + Math.max(0, 1 - back(toolOn)) * 3.2 + (hold ? 0.14 : 0);
  const rnd = Math.random;

  /** Chips leave the cut point, flung along the turn and up, fall, bounce once and settle into the coolant. */
  const stepChips = (dt: number, rate: number) => {
    owed += rate * dt;
    const cap = narrow ? CHIPS.narrow : CHIPS.wide;
    while (owed >= 1 && chips.length < cap) {
      owed--;
      const a = Math.atan2(tool.z, tool.x) + (rnd() - 0.5) * 2.4;
      const sp = 1.2 + 1.8 * rnd();
      chips.push({
        p: [tool.x + Math.cos(a) * TOOL_R, 0.04 + 0.28 * rnd(), tool.z + Math.sin(a) * TOOL_R],
        v: [Math.cos(a) * sp - Math.sin(a) * 1.2, 1.6 + 2.2 * rnd(), Math.sin(a) * sp + Math.cos(a) * 1.2],
        s: 0.035 + 0.03 * rnd(),
        t: 0,
        life: 0.7 + 0.5 * rnd(),
        hot: rnd(),
        seed: [rnd(), rnd(), rnd(), rnd()],
      });
    }
    owed = Math.min(owed, 1);
    chips = chips.filter((k) => k.t < k.life);
    let n = 0;
    for (const k of chips) {
      k.t += dt;
      k.v[1] -= 11 * dt;
      for (let i = 0; i < 3; i++) k.p[i] += k.v[i] * dt;
      const floor = heightAt(k.p[0], k.p[2], cut, tool) + k.s / 2;
      if (k.p[1] < floor && k.v[1] < 0) {
        k.p[1] = floor;
        k.v[1] *= -0.3;
        k.v[0] *= 0.4;
        k.v[2] *= 0.4;
      }
      const s = k.s * Math.min(1, k.t * 14) * (1 - ss(k.life - 0.25, k.life, k.t));
      const o = n++ * STRIDE;
      data.set(k.p, o);
      data[o + 3] = s;
      data[o + 4] = s * 0.45;
      data[o + 5] = s * 0.8;
      const heat = Math.max(0, 1 - k.t * 2.5) * k.hot;
      data[o + 12] = 0.6 + 0.4 * heat;
      data[o + 13] = 0.62 + 0.05 * heat;
      data[o + 14] = 0.64 - 0.35 * heat;
      data.set(k.seed, o + 24);
      data[o + 30] = 4;
    }
    return n;
  };

  const era: EraModule = {
    id: "undrd",
    pose: { yaw: -27, pitch: 49, zoom: 1, tz: 0 },
    glsl: { head: HEAD, seep: SEEP, object: OBJECT, alive: ALIVE },
    uniforms: ["uRun", "uHeld", "uSpin", "uPass", "uTool"],
    update(f: EraFrame) {
      narrow = f.narrow;
      const moving = !hold && f.quality > 0 && !f.still;
      if (moving) {
        run += f.dt;
        spin += f.dt * 26;
      }
      // The block lands uncut and leaves machined; the tool rides the pass, stroking back a little while it waits.
      cut = f.still ? STILL_CUT : ss(0.04, 0.8, f.progress);
      tool = toolAt(cut, f.still ? 0 : 0.035 * (1 - Math.cos(run * 1.7)));
      toolOn = f.stages[2];
      const advancing = lastCut >= 0 && cut > lastCut + 1e-5;
      lastCut = cut;
      chipsOn = f.quality === 2 && !f.still && !hold && toolOn > 0.9;
      thrown = chipsOn ? stepChips(Math.min(0.1, f.real), advancing ? 60 : 16) : 0;
      if (!chipsOn) chips = [];
      return (f.w > 0.002 && moving) || thrown > 0;
    },
    upload(gl, at) {
      const c = Math.min(1, cut) * PASSES;
      gl.uniform1f(at.uRun, run);
      gl.uniform1f(at.uHeld, hold ? 1 : 0);
      gl.uniform1f(at.uSpin, spin);
      gl.uniform2f(at.uPass, Math.floor(c), c - Math.floor(c));
      gl.uniform4f(at.uTool, tool.x, tool.z, back(toolOn), traced ? 1 : 0);
    },
    voxels: undrdVoxels,
    meshPose() {
      const y = toolY();
      const c = Math.cos(spin);
      const sn = Math.sin(spin);
      pose.fill(0);
      for (const k of [0, 5, 10, 15, 16, 21, 26, 31, 37, 47]) pose[k] = 1;
      pose.set([tool.x, y, tool.z], 28);
      pose.set([c, 0, -sn, 0, 0, 1, 0, 0, sn, 0, c, 0, tool.x, y, tool.z, 1], 32);
      traced = false;
      return pose;
    },
    burst: () => ({ data, count: thrown, chips: true }),
    debug: () => ({ cut, tool, chips: thrown, hold }),
    toy(action) {
      hold = action === "hold";
    },
    props(layer) {
      const tag = createTag(layer, palette.acc);
      const sign = (v: number) => (v < 0 ? "−" : "+") + Math.abs(v * 40).toFixed(1).padStart(5, "0");
      return {
        place(cam, view, f, alpha, clear) {
          const s3 = f.stages[2];
          const head = project(cam, view, tool.x, 1.5 + Math.max(0, 1 - back(s3)) * 3.2, tool.z);
          const pass = Math.min(PASSES, 1 + tool.pass);
          const word = hold ? gcode.hold : gcode.run;
          const passText = gcode.pass.replace("{n}", String(pass).padStart(2, "0")).replace("{total}", String(PASSES).padStart(2, "0"));
          tag.colour(hold ? AMBER_HEX : palette.acc);
          tag.set(`<b>${word}</b> X${sign(tool.x)} Y${sign(-tool.z)} · ${passText}`);
          const y = head.y - 12;
          tag.place(head.x + head.s * 0.38, y, alpha * s3 * clear(y + 10), view.width, view.width < 900);
        },
        hide: () => tag.hide(),
        dispose: () => tag.dispose(),
      };
    },
  };
  return era;
};
