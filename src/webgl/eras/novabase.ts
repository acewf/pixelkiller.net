/**
 * 09 Novabase: module 1 of 12 (spec #28, 4.12), the second light era. Loaded by the director when its section is
 * near. Its ground (the dawn ramp to paper-blue in, the dusk ramp out into Roles) is the base floor's (ramps.ts), so it
 * is right before this module arrives.
 *
 * - Seep: the floor becomes ruled graph paper in blue; chart axes come up along two grid lines behind the plan; a
 *   progress bar runs along the grid row in front of it, filled to the course's progress.
 * - Object: the nine squares are the lesson tiles of a course map (white, a blue edge; the orange tile the final
 *   assessment), in the model's bevelled player frame (public/models/eras/novabase.glb); a silver monitor shows the
 *   course player (a module menu, a quiz, a progress strip, Back and Next), a bar chart stands at the back left, and
 *   seven coin stacks rise along the front into a chart.
 * - Alive: the tiles complete one by one as you scroll, each with a tick; a line chart draws itself across the floor
 *   between the axes.
 * - Pointer: the tile under it highlights.
 * - Toy: "Next lesson": the module counter (DOM, every tier) goes up and a tile completes; Next presses in on the
 *   monitor and its progress strip fills to the count. At 12 the course is complete; again, it starts over.
 * - Voxels: the nine lesson tiles (the orange one orange), and the frame, monitor, chart and coins cut from the model.
 */
import { site } from "@/content/site";
import { createTag } from "@/components/eras/props/tag";
import { MODULES, MODULES_DONE, nextLesson } from "@/components/eras/toys/logic";
import { ERAS, hexToRgb, type Rgb } from "@/theme/eras";
import { clamp01, ss } from "./build";
import { project } from "./camera";
import type { EraFactory, EraFrame, EraModel, EraModule, EraPiece, Vox } from "./types";
import { createKit, planPieces, rgbs, toVox } from "./voxels";

/** The chunk's marker: the e2e suite checks this module is fetched only when its section is near. */
const MARKER = "pk-era-module:novabase";

const palette = ERAS.novabase;
const TILE_TOP = 0.04;
const PAPER: Rgb = [0.957, 0.969, 0.984];

/** Tiles completed by scroll at section progress `progress`: none at the top, all nine as the rows run out. */
export const tilesByScroll = (progress: number) => Math.min(9, Math.floor(10 * clamp01((progress - 0.08) / 0.72)));

/** Tiles a module count completes: three per four modules, all nine (the final assessment last) at twelve. */
export const tilesByModules = (modules: number) => Math.min(9, Math.floor((Math.max(0, modules) * 9) / MODULES));

/** The course map's order: back row right to left, middle row left to right, front row right to left, ending on the orange tile. */
export const TILE_ORDER = [2, 1, 0, 3, 4, 5, 8, 7, 6] as const;

/** The line chart's values, left to right (0..1 of its height). */
const LINE = [0.2, 0.32, 0.28, 0.46, 0.55, 0.72, 0.9];

const v3 = (c: readonly number[]) => `vec3(${c.map((x) => x.toFixed(4)).join(", ")})`;

const HEAD = /* glsl */ `
uniform float uDone, uProg, uChart;
const vec3 NB = ${v3(hexToRgb(palette.acc))}, PAPERC = ${v3(PAPER)}, SLATEC = vec3(0.541, 0.608, 0.71), NAVYC = ${v3(hexToRgb(palette.ink))};
const float NBV[7] = float[7](${LINE.map((x) => x.toFixed(2)).join(", ")});
float nbOrder(vec2 c){ return abs(c.y - 1.0) < 0.5 ? 3.0 + c.x : c.y * 3.0 + 2.0 - c.x; }
float nbPop(float x){ x = clamp(x, 0.0, 1.0); float y = x - 1.0; return 1.0 + 2.70158 * y * y * y + 1.70158 * y * y; }
`;

/**
 * Ruled graph paper in blue (five lines to a cell, each set fading out where it would run finer than three pixels apart,
 * so it never beats into moiré toward the horizon), the chart's two axes on the grid lines behind the plan, and the
 * progress bar along the grid row in front of it, filled to the course. Light that a dark ramp tone would show as glow
 * is kept faint there. (No comments in the GLSL: they would ship.)
 */
const SEEP = /* glsl */ `
    float nsd = deco * (1.0 - 0.85 * textSide) * (1.0 - under) * flr * exp(-vd * 0.03);
    float reach = smoothstep(0.0, 0.6, seep * 16.0 - r);
    vec2 w5 = max(fwidth(p * 5.0), vec2(1e-4)), g5 = abs(fract(p * 5.0) - 0.5) / w5, k5 = 1.0 - smoothstep(0.15, 0.35, w5);
    float fine = max((1.0 - min(g5.x, 1.0)) * k5.x, (1.0 - min(g5.y, 1.0)) * k5.y);
    vec3 blue = mix(vec3(0.36, 0.5, 0.72), NB, lite);
    pkPaint(blue, fine * 0.2 * reach * nsd * (0.3 + 0.7 * lite));
    float ax = min(sdSeg(p, vec2(-1.5, -2.5), vec2(1.7, -2.5)), sdSeg(p, vec2(-1.5, -2.5), vec2(-1.5, -3.6)));
    pkPaint(mix(blue, NAVYC, lite), aa(ax - 0.016, px) * smoothstep(0.25, 0.5, seep) * nsd);
    float pr = sdBox(p - vec2(0.5, 2.5), vec2(2.0, 0.07));
    float fill = step(p.x, -1.5 + 4.0 * uProg);
    pkPaint(mix(vec3(0.8, 0.85, 0.92), NB, fill) * mix(0.55, 1.0, lite), aa(pr, px) * smoothstep(0.3, 0.5, seep) * nsd);
    pkPaint(NAVYC, aa(abs(pr) - 0.008, px) * smoothstep(0.3, 0.5, seep) * nsd * lite);
    col += NB * 0.05 * seep * exp(-r2 / 50.0) * dark * deco * flr;
`;

/**
 * The lesson tiles: white with a blue edge (the final assessment orange), a tick popping in on each completed tile,
 * an empty ring on each one to do, a highlight on the tile under the pointer. (No comments in the GLSL: they would ship.)
 */
const OBJECT = /* glsl */ `
    float live = step(0.0005, rest);
    vec2 tp = pkPlaneAt(rf, ${TILE_TOP}), tc = floor(tp + 1.5), tl = fract(tp + 1.5) - 0.5;
    float onTop = step(max(abs(tp.x), abs(tp.y)), 1.5) * step(max(abs(tl.x), abs(tl.y)), 0.43) * pkPresent(tp, uVin, uVout) * live;
    float onSide = (1.0 - onTop) * inPlan * step(max(abs(f.x - 0.5), abs(f.y - 0.5)), 0.43) * pkPresent(p, uVin, uVout) * live;
    if (onTop > 0.5) {
      float acc = step(tc.x, 0.5) * step(1.5, tc.y), e = max(abs(tl.x), abs(tl.y));
      float s = nbPop(uDone - nbOrder(tc));
      vec3 c = mix(mix(PAPERC, vec3(1.0, 0.74, 0.62), acc), mix(NB, vec3(0.6, 0.18, 0.06), acc), aa(0.39 - e, px));
      float hot = step(max(abs(uPtr.x + 1.0 - tc.x), abs(uPtr.y + 1.0 - tc.y)), 0.5) * uPtr.z;
      c = mix(c, vec3(1.0, 0.78, 0.25), aa(abs(e - 0.355) - 0.02, px) * hot);
      vec2 q = tl / max(s, 0.001);
      float tk = min(sdSeg(q, vec2(-0.17, 0.0), vec2(-0.05, 0.13)), sdSeg(q, vec2(-0.05, 0.13), vec2(0.19, -0.15))) * s;
      c = mix(c, mix(vec3(0.17, 0.53, 0.29), PAPERC, acc), aa(tk - 0.035 * s, px) * step(0.01, s));
      c = mix(c, mix(SLATEC, vec3(0.6, 0.18, 0.06), acc), aa(abs(length(tl) - 0.12) - 0.014, px) * (1.0 - step(0.01, s)));
      col = mix(col, c, deco);
      zHit = dot(vec3(tp.x, ${TILE_TOP}, tp.y) - uCam, uF);
    } else if (onSide > 0.5) {
      vec2 tw = abs(f - 0.5);
      col = mix(col, mix(NB * 0.9, ACC * 0.75, isAcc) * (tw.x > tw.y ? 1.0 : 0.78), deco);
    }
`;

/** The line chart, drawn across the floor between the axes, segment by segment. (No comments in the GLSL: they would ship.) */
const ALIVE = /* glsl */ `
    float nsd = deco * (1.0 - 0.85 * textSide) * (1.0 - under) * flr * exp(-vd * 0.03);
    float lc = 1e3, dots = 1e3;
    vec2 a0 = vec2(-1.2, -2.5 - 0.95 * NBV[0]);
    for (int k = 1; k < 7; k++) {
      float fk = float(k);
      vec2 a1 = vec2(-1.2 + fk * 0.45, -2.5 - 0.95 * NBV[k]);
      float g = clamp(uChart * 6.0 - fk + 1.0, 0.0, 1.0);
      if (g > 0.0) lc = min(lc, sdSeg(p, a0, mix(a0, a1, g)));
      if (g >= 1.0) dots = min(dots, length(p - a1));
      a0 = a1;
    }
    if (uChart > 0.0) dots = min(dots, length(p - vec2(-1.2, -2.5 - 0.95 * NBV[0])));
    pkPaint(mix(vec3(0.36, 0.5, 0.72), NB, lite), aa(lc - 0.022, px) * nsd);
    pkPaint(vec3(0.79, 0.6, 0.18), aa(dots - 0.05, px) * nsd);
`;

/** The model's parts the mesh pass draws, in this order. */
const DRAW = ["frame", "monitor", "screen", "progress", "back", "next", "chart", "coins"] as const;

/** Its model: what the mesh pass draws, and what is cut into pieces (the progress strip is drawn only). */
export const MODEL: EraModel = {
  name: "novabase",
  draw: DRAW,
  cut: [{ parts: ["frame", "monitor", "screen", "back", "next", "chart", "coins"], count: [216, 54] }],
};

/** Its object as voxels: the nine lesson tiles, and the model cut into the body. */
export function novabaseVoxels(narrow: boolean, cut?: readonly EraPiece[][]): { inn: Vox[] } {
  const kit = createKit(narrow, 2004);
  const fly = rgbs(palette.flight);
  const tiles = planPieces(kit, 0.86, TILE_TOP, TILE_TOP / 2, () => PAPER, fly).map((v) => ({ ...v, part: "lesson tile" }));
  return { inn: [...tiles, ...(cut ? toVox(cut[0], kit, fly) : [])] };
}

/** The monitor's place and the way its face looks (the model turns it by -20 degrees), and its progress strip's left end. */
const MONITOR: readonly [number, number] = [2, -1];
const FACE = (-20 * Math.PI) / 180;
const STRIP_LEFT = -0.16;

export const createEra: EraFactory = () => {
  performance.mark(MARKER);
  const copy = site.work.eras.stage.novabase;
  // The toy may have been pressed before this module arrived: count its ticked modules.
  const ticked = document.querySelectorAll("#era-novabase .pk-course i[data-on]").length;
  let modules = ticked || MODULES_DONE;
  let done = 0;
  let shown = 0;
  let chart = 0;
  let press = 9;
  let still = false;
  const pose = new Float32Array(DRAW.length * 16);
  const u: [number, number] = [Math.cos(FACE), -Math.sin(FACE)];
  const n: [number, number] = [Math.sin(FACE), Math.cos(FACE)];
  const left: [number, number] = [MONITOR[0] + STRIP_LEFT * u[0], MONITOR[1] + STRIP_LEFT * u[1]];
  const ident = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

  const era: EraModule = {
    id: "novabase",
    pose: { yaw: -20, pitch: 40, zoom: 0.95, tz: -0.3, tx: 0.75, ty: -0.41 },
    poseMobile: { yaw: -20, pitch: 42, zoom: 0.95, tz: -0.3, tx: 0.17, ty: -0.27 },
    glsl: { head: HEAD, seep: SEEP, object: OBJECT, alive: ALIVE, take: "step(box, 1.5) * pkPresent(p, uVin, uVout)", accGlow: "1.0 - rest" },
    uniforms: ["uDone", "uProg", "uChart"],
    update(f: EraFrame) {
      still = f.still;
      done = still ? 6 : Math.max(tilesByScroll(f.progress), tilesByModules(modules));
      chart = still ? 1 : f.stages[2];
      press += f.real;
      // A tile completes with a pop (wall clock), up or down to the count.
      const before = shown;
      shown = still ? done : shown + Math.sign(done - shown) * Math.min(Math.abs(done - shown), f.real / 0.35);
      return (f.w > 0.002 && !still && f.quality > 0) || shown !== before || press < 0.4;
    },
    upload(gl, at) {
      gl.uniform1f(at.uDone, shown);
      gl.uniform1f(at.uProg, modules / MODULES);
      gl.uniform1f(at.uChart, chart);
    },
    voxels: novabaseVoxels,
    model: MODEL,
    meshPose() {
      for (let i = 0; i < DRAW.length; i++) pose.set(ident, i * 16);
      // The strip fills to the course's progress, from its left end; Next presses in, along the screen's normal.
      const k = Math.max(0.02, modules / MODULES);
      const m = [1 + (k - 1) * u[0] * u[0], (k - 1) * u[0] * u[1], (k - 1) * u[1] * u[0], 1 + (k - 1) * u[1] * u[1]];
      pose.set([m[0], 0, m[2], 0, 0, 1, 0, 0, m[1], 0, m[3], 0, left[0] - (m[0] * left[0] + m[1] * left[1]), 0, left[1] - (m[2] * left[0] + m[3] * left[1]), 1], 3 * 16);
      const d = still ? 0 : -0.02 * Math.sin(Math.PI * clamp01(press / 0.35));
      pose.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, n[0] * d, 0, n[1] * d, 1], 5 * 16);
      return pose;
    },
    toy(action) {
      modules = action === "restart" ? 0 : nextLesson(modules);
      press = 0;
    },
    debug: () => ({ modules, tiles: done, shown: +shown.toFixed(3), chart: +chart.toFixed(3) }),
    props(layer) {
      const tag = createTag(layer, palette.acc, { bright: palette.acc, ground: "#ffffff" });
      return {
        place(cam, view, f, alpha, clear) {
          const p = project(cam, view, 2.6, 0, 2.5);
          tag.set(copy.course.replace("{n}", String(modules)).replace("{total}", String(MODULES)).replace("{p}", String(Math.round((modules / MODULES) * 100))));
          tag.place(p.x + 20, p.y + 6, alpha * ss(0, 1, f.stages[2]) * (f.narrow ? 0 : 1) * clear(p.y + 16), view.width, f.narrow);
        },
        hide: () => tag.hide(),
        dispose: () => tag.dispose(),
      };
    },
  };
  return era;
};
