/**
 * 01 Undrd: the machine shop (spec #28, 4.4; #35). Loaded by the director when its section is near.
 *
 * - Seep: coolant-cyan light; grid lines near the part become toolpaths, dashes running along them; the pointer is
 *   a jog crosshair along the grid.
 * - Object: a stock outline draws itself round the plan, the block lands in it as voxels, cell by cell, and scrolling
 *   through the section machines it in eight passes, leaving nine bosses (the cube's bottom layer) and the rim: four
 *   rings from the outside in, then the four streets between the bosses. Each pass is cut where the tool has been, so
 *   the removal follows it. A heightfield marched in nine steps with a five-step refine.
 * - Alive: the tool, the model's (public/models/eras/undrd.glb, FreeCAD): a spindle head, a spindle, a holder, a collet
 *   and a fluted end mill that turn, and a coolant line, on the mesh pass in the scene's depth. It drops in, rides the
 *   current pass down in the pocket (the stock's walls in front of it hide its foot, and it hides what is behind it,
 *   cubes included), and throws chips from the cut point (small cubes on the era's own buffer, off at Q1 and under
 *   reduced motion). The block sits in the model's vise. A live G-code tag.
 * - Toy: feed hold winds the spindle and the feed down, lifts the tool a little on a spring, stops new chips (those in
 *   the air land) and eases the shop to amber; releasing it runs them all back up.
 * - Voxels: nine steel bosses (the orange one orange), the rim, the stock round them and the streets between them, each
 *   piece in one floor cell or gated with its band (`at`, as `undrdH` does in the shader), and the vise cut from the
 *   model; it leaves milled, the bosses, the rim and the vise: the rest went as chips.
 */
import { site } from "@/content/site";
import { ERAS } from "@/theme/eras";
import { createTag } from "@/components/eras/props/tag";
import { dur } from "@/motion/tokens";
import { stepSpring, type SpringOptions, type SpringState } from "@/motion/spring";
import { ss } from "./build";
import { project } from "./camera";
import type { EraFactory, EraFrame, EraModel, EraModule, EraPiece, V3, Vox } from "./types";
import { band, createKit, type Footprint, inCells, planPieces, rgbs, STRIDE, strip, toVox } from "./voxels";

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
    g[0] = 0;
    g[1] = Math.sign(z) * 0.5;
    return { pass: z < 0 ? 4 : 6, along: (z < 0 ? x : -x) / (2 * BLOCK.boss) + 0.5, gate: g };
  }
  if (Math.abs(ax - 0.5) < BLOCK.street) {
    g[0] = Math.sign(x) * 0.5;
    g[1] = 0;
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

/** The spindle's turn (radians a second) at full feed. */
const SPIN_RATE = 26;
/** Feed hold: the light eases over `dur[2]`, the spindle winds down and up over `dur[3]`, and the tool lifts this far on a spring. */
const HOLD_EASE = dur[2] / 1000;
const SPIN_EASE = dur[3] / 1000;
const HOLD_LIFT = 0.14;
const LIFT: SpringOptions = { stiffness: 196, damping: 0.55 };

/** The still frame (reduced motion): the block machined this far, the tool parked in its pass. */
const STILL_CUT = 0.62;
/** Chips: how many fly at once, from 900 px up and below. */
export const CHIPS = { wide: 28, narrow: 10 } as const;

const HEAD = /* glsl */ `
uniform float uRun, uHeld;
uniform vec2 uPass;
uniform vec4 uTool;
const vec3 CYAN = ${v3(palette.glow)}, AMBER = ${v3(AMBER)};
vec3 undrdCool(){ return mix(CYAN, AMBER, uHeld); }
float undrdBand(float k, float px){ return 1.0 - smoothstep(0.15, 0.35, k * px / TAU); }
float undrdH(vec2 p, float hS, out float pass, out float boss){
  float b = max(abs(p.x), abs(p.y)), s = 0.0; vec2 a = abs(p), g = p; pass = -1.0; boss = 0.0;
  if (b > 2.5) return 0.0;
  if (b > 2.2) {}
  else if (b > 1.41) { pass = min(floor((2.2 - b) / 0.1975), 3.0); s = fract(atan(p.y, p.x) / TAU + 0.625); if (a.y > 1.41) { if (a.y < 1.5) g.y = sign(p.y) * 1.51; } else if (a.x < 1.5) g.x = sign(p.x) * 1.51; }
  else if (abs(a.y - 0.5) < 0.09) { pass = p.y < 0.0 ? 4.0 : 6.0; s = (p.y < 0.0 ? p.x : -p.x) / 2.82 + 0.5; g = vec2(0.0, sign(p.y) * 0.5); }
  else if (abs(a.x - 0.5) < 0.09) { pass = p.x > 0.0 ? 5.0 : 7.0; s = (p.x > 0.0 ? p.y : -p.y) / 2.82 + 0.5; g = vec2(sign(p.x) * 0.5, 0.0); }
  else boss = 1.0;
  if (pkPresent(g, uVin, uVout) < 0.5) return 0.0;
  if (pass >= 0.0 && (pass < uPass.x || (pass == uPass.x && (s < uPass.y || length(p - uTool.xy) < ${TOOL_R + 0.005})))) return 0.0;
  return hS;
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
 * and the pocket floor with the rings and streets already cut and the pass being cut lit. The fine machining marks fade
 * out (`undrdBand`) where they would fall finer than about three pixels apart, so they never beat into moiré.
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
          if (boss > 0.5) { float hm = 0.5 - max(abs(hf.x), abs(hf.y)); c = metal * (0.84 + 0.16 * smoothstep(0.09, 0.16, hm)) + 0.025 * sin(dot(hp, vec2(70.0, 40.0))) * undrdBand(80.6, px); }
          else { c = vec3(0.105, 0.125, 0.135) + 0.012 * sin(hp.x * 60.0) * undrdBand(60.0, px); c += cool * 0.5 * (1.0 - smoothstep(0.0, px * 2.0, abs(hb - 2.5))) + INK * 0.14 * (1.0 - smoothstep(0.0, px * 2.0, abs(hb - 2.2))); }
        } else if (hy > 1e-3) {
          float xw = boss > 0.5 ? step(abs(hf.y), abs(hf.x)) : step(abs(hp.y), abs(hp.x));
          c = (boss > 0.5 ? metal : vec3(0.19, 0.22, 0.235)) * mix(0.39, 0.63, xw) * (0.62 + 0.38 * hy / hS);
          c += cool * 0.35 * exp(-dot(hp - uTool.xy, hp - uTool.xy) / 0.03) * uTool.z;
        } else if (hb < 2.2 && pass >= 0.0) {
          float edge = abs(fract((2.2 - hb) / 0.1975 + 0.5) - 0.5) * 0.1975 + step(hb, 1.41);
          c = mix(vec3(0.022, 0.04, 0.045), cool, 0.3 * (1.0 - smoothstep(px * 0.8, px * 2.2, edge)) + 0.16 * step(abs(pass - uPass.x), 0.1));
          c += 0.015 * sin(atan(hp.y, hp.x) * 220.0) * step(1.41, hb) * undrdBand(220.0 / max(length(hp), 0.5), px);
          a = 0.92;
        } else a = 0.0;
        col = mix(col, c, a * deco);
      }
    }
`;

/** The coolant's glow round the cut point (the tool itself is the model's, on the mesh pass). */
const ALIVE = /* glsl */ `
    vec3 cool = undrdCool();
    vec2 td = p - uTool.xy; float tdd = dot(td, td);
    col += cool * exp(-tdd / 0.7) * 0.22 * uTool.z * dark * deco * flr;
`;

/**
 * Its object as voxels. The plan's pieces are the bosses; the body is the rim, the stock round the bosses (two pieces
 * across, gated with its band) and the streets between them (gated on their lines), each about `len` long.
 */
export function undrdVoxels(narrow: boolean, cut?: readonly EraPiece[][]): { inn: Vox[]; out: Vox[] } {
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
  // A street goes as one line (gated at its middle, as the shader gates it): below 900 px, one piece a segment.
  const line = (a: number, b: number, sg: number, alongX: boolean) =>
    narrow
      ? [{ ...(alongX ? steel(a, b, sg - w, sg + w) : steel(sg - w, sg + w, a, b)), at: (alongX ? [0, sg] : [sg, 0]) as [number, number] }]
      : strip(a, b, sg - w, sg + w, len, 1, alongX, steel, () => (alongX ? [0, sg] : [sg, 0]));
  const streets = [-0.5, 0.5].flatMap((sg) => [
    ...line(-B, B, sg, true),
    ...[[-B, -0.5 - w], [-0.5 + w, 0.5 - w], [0.5 + w, B]].flatMap(([a, b]) => line(a, b, sg, false)),
  ]);
  const bosses = planPieces(kit, 0.82, BLOCK.h, BLOCK.h / 2, () => [0.6, 0.61, 0.62], fly).map((v) => ({ ...v, part: "boss", k: "box" as const }));
  const vise = cut ? toVox(cut[0], kit, fly) : [];
  return { inn: [...bosses, ...rim, ...stock, ...streets, ...vise], out: [...bosses, ...rim, ...vise] };
}

/** The model's parts the mesh pass draws (the stock is the heightfield's, which the passes cut). */
const DRAW = ["endmill", "collet", "holder", "spindle", "head", "coolant", "vise"] as const;
/** The parts that turn with the spindle. */
const SPINS = 3;

interface Chip {
  p: V3;
  v: V3;
  s: number;
  t: number;
  life: number;
  hot: number;
  seed: number[];
}

/** Its model: what the mesh pass draws, and what is cut into pieces (types.ts `EraModel`). */
export const MODEL: EraModel = { name: "undrd", draw: DRAW, cut: [{ parts: ["vise"], count: [36, 10] }] };

export const createEra: EraFactory = () => {
  performance.mark(MARKER);
  const gcode = site.work.eras.stage.gcode;
  // The toy may have been pressed before this module arrived: start from the button's state.
  let hold = document.getElementById("toy-undrd")?.getAttribute("aria-pressed") === "true";
  /** Feed hold as the shop shows it: the amber (0..1), the spindle's feed (1 running, 0 held) and the tool's lift. */
  let held = hold ? 1 : 0;
  let feed = hold ? 0 : 1;
  const lift: SpringState = { value: hold ? HOLD_LIFT : 0, velocity: 0 };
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
  /** The model's parts' transforms: the end mill, collet and holder turn, the spindle and head ride the pass. */
  const pose = new Float32Array(DRAW.length * 16);
  const rnd = Math.random;

  /**
   * Chips leave the cut point whole (cut from the stock the pass removes, inside the slot), flung along the turn and up,
   * fall, bounce once and settle into the coolant. `rate` 0 throws none and lets those in the air land.
   */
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
      const s = k.s * (1 - ss(k.life - 0.25, k.life, k.t));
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
    pose: { yaw: -27, pitch: 49, zoom: 0.78, tz: 0, tx: 0.73, ty: 1.38 },
    poseMobile: { yaw: -27, pitch: 49, zoom: 0.67, tz: 0, tx: 0.16, ty: 1.37 },
    glsl: { head: HEAD, seep: SEEP, object: OBJECT, alive: ALIVE },
    uniforms: ["uRun", "uHeld", "uPass", "uTool"],
    update(f: EraFrame) {
      narrow = f.narrow;
      // Feed hold eases in and out (wall clock); a still frame shows where it ends.
      const on = hold ? 1 : 0;
      const k = (tau: number) => (f.still ? 1 : 1 - Math.exp(-f.real / tau));
      held += (on - held) * k(HOLD_EASE);
      feed += (1 - on - feed) * k(SPIN_EASE);
      if (f.still) lift.value = on * HOLD_LIFT;
      const easing = (!f.still && stepSpring(lift, on * HOLD_LIFT, Math.min(0.1, f.real), LIFT)) || Math.abs(held - on) + Math.abs(feed + on - 1) > 0.004;
      const moving = feed > 0.002 && f.quality > 0 && !f.still;
      if (moving) {
        run += f.dt * feed;
        spin += f.dt * SPIN_RATE * feed;
      }
      // The block lands uncut and leaves machined; the tool rides the pass, stroking back a little while it waits.
      cut = f.still ? STILL_CUT : ss(0.04, 0.8, f.progress);
      tool = toolAt(cut, f.still ? 0 : 0.035 * (1 - Math.cos(run * 1.7)));
      toolOn = f.stages[2];
      const advancing = lastCut >= 0 && cut > lastCut + 1e-5;
      lastCut = cut;
      // Feed hold (or the tool lifting out) stops new chips; those in the air land. Q1 and still frames have none.
      chipsOn = f.quality === 2 && !f.still;
      const emit = chipsOn && !hold && toolOn > 0.9;
      thrown = chipsOn && (emit || chips.length) ? stepChips(Math.min(0.1, f.real), emit ? (advancing ? 60 : 16) : 0) : 0;
      if (!chipsOn) chips = [];
      return (f.w > 0.002 && (moving || easing)) || thrown > 0;
    },
    upload(gl, at) {
      const c = Math.min(1, cut) * PASSES;
      gl.uniform1f(at.uRun, run);
      gl.uniform1f(at.uHeld, held);
      gl.uniform2f(at.uPass, Math.floor(c), c - Math.floor(c));
      gl.uniform4f(at.uTool, tool.x, tool.z, back(toolOn), 0);
    },
    voxels: undrdVoxels,
    model: MODEL,
    meshPose() {
      // The tool drops in from above as the era comes alive, and lifts a little on feed hold.
      const y = 0.004 + Math.max(0, 1 - back(toolOn)) * 3.2 + lift.value;
      const c = Math.cos(spin);
      const sn = Math.sin(spin);
      for (let i = 0; i < DRAW.length; i++) {
        const turn = i < SPINS;
        const ride = i < DRAW.length - 1;
        pose.set([turn ? c : 1, 0, turn ? -sn : 0, 0, 0, 1, 0, 0, turn ? sn : 0, 0, turn ? c : 1, 0, ride ? tool.x : 0, ride ? y : 0, ride ? tool.z : 0, 1], i * 16);
      }
      return pose;
    },
    burst: () => ({ data, count: thrown, chips: true }),
    debug: () => ({ cut, tool, chips: thrown, hold, held }),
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
          tag.colour(held > 0.5 ? AMBER_HEX : palette.acc);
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
