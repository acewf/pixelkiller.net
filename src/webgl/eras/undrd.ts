/**
 * 01 Undrd: the machine shop (spec #28, 4.4). Loaded by the director when its section is near.
 *
 * - Seep: coolant-cyan light; grid lines near the part become toolpaths, dashes running along them; the pointer is
 *   a jog crosshair along the grid.
 * - Object: a stock outline draws itself round the plan, the block lands in it as voxels, cell by cell, and scrolling
 *   through the section machines it from the outside in, leaving nine bosses (the cube's bottom layer). A heightfield
 *   marched in nine steps with a five-step refine.
 * - Alive: the cutter's hot spot and its sparks; the spindle (SVG) rides the current pass with a live G-code tag.
 * - Toy: feed hold stops the spindle and the shop goes amber.
 * - Voxels: nine steel bosses (the orange one orange), a rim and the stock between; leaving, the milled stock is swarf
 *   that rises from the pocket floor at size zero.
 */
import { site } from "@/content/site";
import { ERAS } from "@/theme/eras";
import { createSpindle } from "@/components/eras/props/spindle";
import { createTag } from "@/components/eras/props/tag";
import { ss } from "./build";
import { project } from "./camera";
import type { EraFactory, EraFrame, EraModule, V3, Vox } from "./types";
import { body, createKit, inPlan, planPieces, rgbs, ring } from "./voxels";

/** The chunk's marker: the e2e suite checks this module is fetched only when its section is near. */
const MARKER = "pk-era-module:undrd";

const palette = ERAS.undrd;
const v3 = (c: readonly number[]) => `vec3(${c.map((x) => x.toFixed(4)).join(", ")})`;
/** Feed hold: the shop goes amber. */
const AMBER_HEX = "#f5b841";
const AMBER = [0.96, 0.72, 0.25];

/** The cutter's path: round the stock while it is thick, then up and down the streets between the bosses. */
const STREET: readonly (readonly [number, number])[] = [
  [-1.5, -0.5], [1.5, -0.5], [1.5, 0.5], [-1.5, 0.5], [-1.5, 1.5], [-0.5, 1.5],
  [-0.5, -1.5], [0.5, -1.5], [0.5, 1.5], [1.5, 1.5], [1.5, -1.5], [-1.5, -1.5],
];
function along(pts: readonly (readonly [number, number])[], dist: number): [number, number] {
  const n = pts.length;
  const len = pts.map((a, i) => Math.hypot(pts[(i + 1) % n][0] - a[0], pts[(i + 1) % n][1] - a[1]));
  const total = len.reduce((a, b) => a + b, 0);
  let d = ((dist % total) + total) % total;
  for (let i = 0; i < n; i++) {
    if (d <= len[i]) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const t = d / len[i];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    }
    d -= len[i];
  }
  return [pts[0][0], pts[0][1]];
}
/** Where the tool is for a cut depth and a run time (floor x, z). */
export function toolAt(cut: number, run: number): [number, number] {
  if (cut < 0.6) {
    const hs = Math.max(1.58, 2.14 - cut * 1.1667);
    return along([[-hs, -hs], [hs, -hs], [hs, hs], [-hs, hs]], run * 2.2);
  }
  return along(STREET, run * 2.2);
}

/** Overshoot as the spindle drops in. */
const back = (x: number) => {
  const t = Math.min(1, Math.max(0, x)) - 1;
  return 1 + 2.70158 * t * t * t + 1.70158 * t * t;
};

/** The still frame (reduced motion): the block machined this far, the spindle parked. */
const STILL_CUT = 0.78;
const STILL_RUN = 3.1;
const PASSES = 8;

const HEAD = /* glsl */ `
uniform float uRun, uCut, uHeld, uSparks;
uniform vec3 uTool;
const vec3 CYAN = ${v3(palette.glow)}, AMBER = ${v3(AMBER)};
vec3 undrdCool(){ return mix(CYAN, AMBER, uHeld); }
// A block of stock over the plan. Nine bosses are never cut; the rest is milled away from the outside in.
float undrdH(vec2 p, float hS, out float g, out float boss){
  float b = max(abs(p.x), abs(p.y)); g = 2.0; boss = 0.0;
  if (b > 2.5 || pkPresent(p, uVin, uVout) < 0.5) return 0.0;
  if (b > 2.2) return hS;
  vec2 f = fract(p + 1.5) - 0.5; float m = 0.5 - max(abs(f.x), abs(f.y));
  if (b < 1.5 && m > 0.09) { boss = 1.0; return hS; }
  g = b < 1.5 ? 0.62 + 0.38 * (1.0 - b / 1.5) : (2.2 - b) / 0.7 * 0.6;
  return uCut > g ? 0.0 : hS;
}
`;

const SEEP = /* glsl */ `
    vec3 cool = undrdCool();
    col += cool * 0.075 * seep * exp(-r2 / 60.0) * dark * deco * flr;
    // Grid lines near the part become toolpaths, dashes running along them.
    float hx = hash(vec2(floor(q.x), 7.0)), hz = hash(vec2(3.0, floor(q.y)));
    float dX = step(0.5, fract(q.y * 0.5 - uRun * (0.2 + hx * 0.4) + hx * 9.0)), dZ = step(0.5, fract(q.x * 0.5 + uRun * (0.2 + hz * 0.4) + hz * 9.0));
    float tr = (lineX * dX * smoothstep(hx * 0.8, hx * 0.8 + 0.2, seep) + lineZ * dZ * smoothstep(hz * 0.8, hz * 0.8 + 0.2, seep)) * exp(-r2 / 80.0) * thin;
    col = mix(col, cool, tr * 0.85 * deco * flr * (1.0 - rest * step(box, 2.5)));
    // The pointer is the jog: a crosshair along the grid.
    vec2 jp = abs(p - uPtr.xy) / vec2(fwidth(p.x), fwidth(p.y));
    float jog = (1.0 - min(jp.x, 1.0)) * exp(-abs(p.y - uPtr.y) * 0.4) + (1.0 - min(jp.y, 1.0)) * exp(-abs(p.x - uPtr.x) * 0.4);
    col = mix(col, cool, jog * 0.5 * seep * uPtr.z * deco * flr);
    // The stock outline draws itself round the plan, and marks where the block will land.
    float ang = fract(atan(p.y, p.x) / TAU + 0.625);
    col = mix(col, cool, aa(abs(sdBox(p, vec2(2.5))) - px, px) * step(ang, smoothstep(0.2, 0.5, uW)) * (1.0 - rest) * 0.8 * deco * flr);
`;

const OBJECT = /* glsl */ `
    vec3 cool = undrdCool();
    float hS = 0.36 * step(0.0005, rest);
    vec2 pt = pkPlaneAt(rf, max(hS, 0.001));
    if (hS > 0.002 && (max(abs(pt.x), abs(pt.y)) < 2.95 || box < 2.6)) {
      float g = 2.0, boss = 0.0, hy = -1.0, yPrev = hS; vec2 hp = p;
      for (int i = 0; i < 9; i++) {
        float y = hS * (1.0 - float(i) / 8.0); vec2 pp = pkPlaneAt(rf, y);
        float gg, bb; float h = undrdH(pp, hS, gg, bb);
        if (h >= y - 1e-4) {
          float a = yPrev, b = y; g = gg; boss = bb; hp = pp;
          if (i > 0 && h > 0.0) for (int k = 0; k < 5; k++) {
            float mid = 0.5 * (a + b); vec2 pm = pkPlaneAt(rf, mid); float g2, b2;
            if (undrdH(pm, hS, g2, b2) >= mid - 1e-4) { b = mid; hp = pm; g = g2; boss = b2; } else a = mid;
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
          // A top face: a boss, or the stock with its rim.
          if (boss > 0.5) { float hm = 0.5 - max(abs(hf.x), abs(hf.y)); c = metal * (0.84 + 0.16 * smoothstep(0.09, 0.16, hm)); }
          else { c = vec3(0.105, 0.125, 0.135) + 0.012 * sin(hp.x * 60.0); c += cool * 0.5 * (1.0 - smoothstep(0.0, px * 2.0, abs(hb - 2.5))) + INK * 0.14 * (1.0 - smoothstep(0.0, px * 2.0, abs(hb - 2.2))); }
        } else if (hy > 1e-3) {
          // A wall: two of the cube's tones.
          float xw = boss > 0.5 ? step(abs(hf.y), abs(hf.x)) : step(abs(hp.y), abs(hp.x));
          c = (boss > 0.5 ? metal : vec3(0.19, 0.22, 0.235)) * mix(0.39, 0.63, xw) * (0.62 + 0.38 * hy / hS);
        } else if (hb < 2.2 && g < 1.5) {
          // The pocket floor, with the passes left in it.
          float gw = px * 9.0 * (hb > 1.5 ? 0.857 : 0.253);
          float pass = 1.0 - smoothstep(gw * 0.7, gw * 1.6, abs(fract(g * 9.0) - 0.5));
          float cur = 1.0 - smoothstep(0.0, 0.05, abs(g - uCut));
          c = mix(vec3(0.022, 0.04, 0.045), cool, pass * 0.3 + cur * 0.75); a = 0.9;
        } else a = 0.0;
        col = mix(col, c, a * deco);
      }
    }
`;

const ALIVE = /* glsl */ `
    vec3 cool = undrdCool();
    // The cutter's hot spot and its sparks.
    vec2 td = p - uTool.xy; float tdd = dot(td, td);
    col += (cool * 0.6 + INK * 0.4) * exp(-tdd / 0.02) * uTool.z * deco * flr;
    col += cool * exp(-tdd / 0.7) * 0.22 * uTool.z * dark * deco * flr;
    for (int k = 0; k < 6; k++) {
      float fk = float(k), tt = uRun * 2.4 + fk * 0.37, ph = fract(tt), an = hash(vec2(fk, floor(tt))) * TAU;
      vec2 sp = uTool.xy + vec2(cos(an), sin(an)) * ph * 0.95; float dd = length(p - sp);
      col += ACC * exp(-dd * dd / 0.004) * (1.0 - ph) * uTool.z * (1.0 - uHeld) * uSparks * deco * flr;
    }
`;

/** Its object as voxels. The plan's pieces are the bosses; the body is the rim and the stock between them. */
export function undrdVoxels(narrow: boolean): { inn: Vox[]; out: Vox[] } {
  const kit = createKit(narrow, 2025);
  const fly = rgbs(palette.flight);
  const steel = (x: number, z: number, sx: number, sz: number): Vox => ({ p: [x, 0.18, z], s: [sx, 0.36, sz], c: [0.15, 0.175, 0.19], f: kit.pick(fly) });
  const rim = ring(2.2, 2.5, 0.294 * kit.q, steel);
  const fill = narrow ? ring(1.5, 2.2, 0.7, steel) : [...ring(1.5, 1.85, 0.35, steel), ...ring(1.85, 2.2, 0.35, steel)];
  if (!narrow) {
    for (const s of [-0.5, 0.5])
      for (let k = 0; k < 16; k++) {
        const a = -1.41 + ((k + 0.5) * 2.82) / 16;
        fill.push(steel(s, a, 0.18, 0.176), steel(a, s, 0.176, 0.18));
      }
  }
  // On the way out the stock has been milled: swarf that rises from the pocket floor.
  const milled = fill.map((v): Vox => ({ p: [v.p[0], 0.02, v.p[2]] as V3, s: [0, 0, 0], c: v.c, f: v.f }));
  const bosses = planPieces(kit, 0.82, 0.36, 0.18, () => [0.6, 0.61, 0.62], fly);
  const park = inPlan(kit);
  return { inn: [...bosses, ...body(kit, [...rim, ...fill], park, fly)], out: [...bosses, ...body(kit, [...rim, ...milled], park, fly)] };
}

export const createEra: EraFactory = () => {
  performance.mark(MARKER);
  const gcode = site.work.eras.stage.gcode;
  // The toy may have been pressed before this module arrived: start from the button's state.
  let hold = document.getElementById("toy-undrd")?.getAttribute("aria-pressed") === "true";
  let run = 0;
  let cut = STILL_CUT;
  let tool: [number, number] = [0, 0];
  let toolOn = 0;
  let sparks = 1;

  const era: EraModule = {
    id: "undrd",
    pose: { yaw: -27, pitch: 49, zoom: 1, tz: 0 },
    glsl: { head: HEAD, seep: SEEP, object: OBJECT, alive: ALIVE },
    uniforms: ["uRun", "uCut", "uHeld", "uSparks", "uTool"],
    update(f: EraFrame) {
      if (f.still) run = STILL_RUN;
      else if (!hold && f.quality > 0) run += f.dt;
      // The block lands uncut and leaves machined.
      cut = f.still ? STILL_CUT : ss(0.04, 0.8, f.progress);
      tool = toolAt(cut, run);
      toolOn = f.stages[2] * (hold ? 0.4 : 1);
      sparks = f.quality === 2 && !f.still ? 1 : 0;
      return f.w > 0.002 && !f.still && f.quality > 0 && !hold;
    },
    upload(gl, at) {
      gl.uniform1f(at.uRun, run);
      gl.uniform1f(at.uCut, cut);
      gl.uniform1f(at.uHeld, hold ? 1 : 0);
      gl.uniform1f(at.uSparks, sparks);
      gl.uniform3f(at.uTool, tool[0], tool[1], toolOn);
    },
    voxels: undrdVoxels,
    toy(action) {
      hold = action === "hold";
    },
    props(layer) {
      const spindle = createSpindle(layer);
      const tag = createTag(layer, palette.acc);
      const sign = (v: number) => (v < 0 ? "−" : "+") + Math.abs(v * 40).toFixed(1).padStart(5, "0");
      return {
        place(cam, view, f, alpha, clear) {
          const s3 = f.stages[2];
          const tip = project(cam, view, tool[0], 0, tool[1]);
          const h = 2.5 * tip.s;
          const drop = (1 - back(s3)) * view.height * 0.5;
          spindle.hold(hold || f.still);
          spindle.place(tip.x, tip.y - drop, h, alpha * ss(0, 0.4, s3) * clear(tip.y));
          const pass = Math.min(PASSES, 1 + Math.floor(cut * PASSES));
          const word = hold ? gcode.hold : gcode.run;
          const passText = gcode.pass.replace("{n}", String(pass).padStart(2, "0")).replace("{total}", String(PASSES).padStart(2, "0"));
          tag.colour(hold ? AMBER_HEX : palette.acc);
          tag.set(`<b>${word}</b> X${sign(tool[0])} Y${sign(-tool[1])} · ${passText}`);
          const y = tip.y - h * 0.62 - drop;
          tag.place(tip.x + h * 0.21, y, alpha * s3 * clear(y + 10), view.width, view.width < 900);
        },
        hide() {
          spindle.hide();
          tag.hide();
        },
        dispose() {
          spindle.dispose();
          tag.dispose();
        },
      };
    },
  };
  return era;
};
