/**
 * 05 Nutri-Ventures: Saturday morning (spec #28, 4.8), the first light era. Loaded by the director when its section
 * is near. Its ground (the dawn ramp in, the dusk ramp out) is the base floor's (ramps.ts), so it is right before this
 * module arrives.
 *
 * - Seep: sprouts and daisies come up at the grid's crossings, nearest the plan first, only where the light has
 *   reached; the ruled lines go slightly hand-drawn.
 * - Object: the nine squares become garden plots; holes open in five of them. The camera drops toward child height.
 * - Alive: five creatures (props/critters.ts) pop up out of the holes one at a time; hills and a sun rise on the
 *   horizon. They blink, breathe and hop; their eyes follow the pointer, and they hop when it passes over them.
 * - Toy: "Make them jump".
 * - Voxels: nine raised plots (alternating sand, the orange one orange), no body: the pool splits from them and merges
 *   into them.
 */
import { site } from "@/content/site";
import { createCritters, CRITTER_STYLE, type Critter } from "@/components/eras/props/critters";
import { put, createTag } from "@/components/eras/props/tag";
import { ERAS } from "@/theme/eras";
import { clamp01, ss } from "./build";
import { project, type Pose } from "./camera";
import type { EraFactory, EraFrame, EraModule, Vox } from "./types";
import { createKit, planPieces, rgbs } from "./voxels";

/** The chunk's marker: the e2e suite checks this module is fetched only when its section is near. */
const MARKER = "pk-era-module:nutri-ventures";

const palette = ERAS["nutri-ventures"];
const v3 = (hex: string) => `vec3(${[1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(4)).join(", ")})`;
const POSE: Pose = { yaw: -15, pitch: 13.5, zoom: 1.04, tz: 0 };

/** Overshoot, then settle: the creatures pop up, the sprouts spring. */
const back = (x: number) => {
  const t = clamp01(x) - 1;
  return 1 + 2.70158 * t * t * t + 1.70158 * t * t;
};

/** How far creature `i` is out of its hole at alive stage `s3`: one at a time. */
export const upAt = (s3: number, i: number) => clamp01((s3 * 1.55 - i * 0.11) / 0.6);

/** Each hole's opening (row by row, 9 cells), once the plots have landed. */
export function holes(w: number): Float32Array {
  const out = new Float32Array(9);
  CRITTER_STYLE.critters.forEach((k, i) => {
    out[k.cell[1] * 3 + k.cell[0]] = ss(0, 1, clamp01(ss(0.68, 0.84, w) * 1.5 - i * 0.1));
  });
  return out;
}

const HEAD = /* glsl */ `
uniform float uHole[9];
const vec3 NAVY = ${v3(palette.ink)}, LEAF = vec3(0.25, 0.66, 0.40), SUNC = vec3(1.0, 0.76, 0.24), PAPER = vec3(1.0, 0.992, 0.965), PINK = vec3(0.94, 0.4, 0.61);
const float NV_YAW = ${((POSE.yaw * Math.PI) / 180).toFixed(5)};
float nvBack(float x){ x = clamp(x, 0.0, 1.0); float y = x - 1.0; return 1.0 + 2.70158 * y * y * y + 1.70158 * y * y; }
`;

/** Sprouts and daisies at the grid's crossings, nearest the plan first, only where the light has reached. */
const SEEP = /* glsl */ `
    vec2 node = round(p - 0.5) + 0.5, dn = p - node; float hn = hash(node * 1.7 + 3.0), nr = length(node);
    float pop = nvBack(clamp((seep * 15.0 - nr) * 0.5 - hn * 1.4, 0.0, 1.0)) * step(1.6, max(abs(node.x), abs(node.y))) * exp(-vd * 0.03);
    if (pop > 0.01 && hn < 0.66) {
      vec2 d = dn / pop; float w = px / pop; float sd = deco * (1.0 - 0.9 * textSide) * (1.0 - under) * lite * flr;
      if (hn < 0.42) {
        float sway = 0.12 * sin(uTime * 1.6 + hn * 40.0);
        float la = length(rot2(-0.6 + sway) * (d + vec2(0.085, 0.0)) / vec2(0.115, 0.052)) - 1.0, lb = length(rot2(0.6 + sway) * (d - vec2(0.085, 0.0)) / vec2(0.115, 0.052)) - 1.0;
        float lf = min(la, lb) * 0.052;
        pkPaint(NAVY, aa(lf - 0.014, w) * sd);
        pkPaint(mix(LEAF, vec3(0.55, 0.82, 0.35), step(0.2, hn)), aa(lf, w) * sd);
      } else {
        float pr = length(d) - (0.105 + 0.04 * cos(5.0 * atan(d.y, d.x) + hn * 9.0));
        pkPaint(NAVY, aa(pr - 0.014, w) * sd);
        pkPaint(mix(PAPER, PINK, step(0.56, hn)), aa(pr, w) * sd);
        pkPaint(SUNC, aa(length(d) - 0.04, w) * sd);
      }
    }
`;

/** The nine squares land as plots; holes open in five, and the other four grow a tuft of leaves. */
const OBJECT = /* glsl */ `
    float hT = 0.03 * step(0.0005, rest);
    vec2 np = pkPlaneAt(rf, hT);
    float nTop = step(max(abs(np.x), abs(np.y)), 1.5) * step(sdRound(fract(np + 1.5) - 0.5, vec2(0.455), 0.14), 0.0) * step(0.001, hT);
    float nWall = (1.0 - nTop) * step(box, 1.5) * step(sdRound(f - 0.5, vec2(0.455), 0.14), 0.0) * step(0.001, hT) * pkPresent(p, uVin, uVout);
    if (nTop > 0.5) { p = np; ci = clamp(floor(np + 1.5), 0.0, 2.0); f = fract(np + 1.5); box = max(abs(np.x), abs(np.y)); isAcc = step(ci.x, 0.5) * step(1.5, ci.y); if (pkPresent(np, uVin, uVout) > 0.5) zHit = dot(vec3(np.x, hT, np.y) - uCam, uF); }
    col = mix(col, mix(vec3(0.62, 0.42, 0.24), vec3(0.8, 0.36, 0.22), isAcc), nWall * deco * lite);
    if (box < 1.5 && pkPresent(p, uVin, uVout) > 0.5) {
      float pd = sdRound(f - 0.5, vec2(0.455), 0.14);
      vec3 soil = mix(vec3(0.96, 0.78, 0.50), vec3(0.93, 0.69, 0.40), mod(ci.x + ci.y, 2.0));
      soil = mix(soil, vec3(1.0, 0.55, 0.36), isAcc);
      vec3 c = mix(col, NAVY, aa(pd - 0.028, px));
      c = mix(c, soil, aa(pd, px));
      float ho = uHole[int(ci.y) * 3 + int(ci.x)];
      float hd = length(f - 0.5) - 0.4 * ho;
      c = mix(c, NAVY, aa(hd - 0.026, px) * step(0.01, ho));
      c = mix(c, vec3(0.2, 0.13, 0.22), aa(hd, px) * step(0.01, ho));
      if (ho < 0.01) {
        vec2 d = f - 0.5; float sway = 0.1 * sin(uTime * 1.3 + ci.x * 2.0 + ci.y);
        float la = length(rot2(sway) * d / vec2(0.07, 0.2)) - 1.0, lb = length(rot2(0.9 + sway) * d / vec2(0.07, 0.17)) - 1.0, lc = length(rot2(-0.9 + sway) * d / vec2(0.07, 0.17)) - 1.0;
        float lf = min(la, min(lb, lc)) * 0.07;
        c = mix(c, NAVY, aa(lf - 0.022, px)); c = mix(c, LEAF, aa(lf, px));
      }
      col = mix(col, c, deco * lite);
    }
`;

/**
 * Above the horizon (only this era's low camera shows it): a sky, two hills, and a sun that comes up with the era.
 * Behind the text the hills are far and pale, with no dark outline. (No comments in the GLSL: they would ship.)
 */
const ALIVE = /* glsl */ `
    if (above > 0.0) {
      float yawOff = atan(-uF.x, -uF.z) - NV_YAW;
      float up = fc.y - ((uShift.y + (-uF.y / length(uF.xz)) / PK_TANF) * 0.5 + 0.5) * uRes.y;
      float skyOn = smoothstep(0.42, 0.82, uW) * lite;
      vec3 sky = mix(ground, mix(vec3(1.0, 0.953, 0.84), vec3(0.72, 0.9, 0.93), clamp(up / (uRes.y * 0.22), 0.0, 1.0)), skyOn);
      vec2 sd = vec2(fc.x - ((uShift.x * 0.5 + 0.5) * uRes.x + 0.16 * uRes.y + yawOff * uRes.y * 0.5), up - (-0.07 + 0.125 * alive) * uRes.y);
      float sr = length(sd), R = 0.052 * uRes.y, w = uRes.y / 900.0;
      float rays = step(0.5, fract(atan(sd.y, sd.x) / TAU * 12.0 + uTime * 0.03)) * step(sr, R * 1.75) * step(R * 1.22, sr);
      sky = mix(sky, mix(SUNC, vec3(1.0, 0.6, 0.3), 0.25), rays * skyOn * 0.9);
      sky = mix(sky, NAVY, aa(abs(sr - R) - 1.6 * w, w) * skyOn);
      sky = mix(sky, SUNC, aa(sr - R, w) * skyOn);
      float n2 = smoothstep(0.42, 0.82, uW);
      float hx1 = fc.x / uRes.y + yawOff * 1.4, hx2 = fc.x / uRes.y + yawOff * 2.6;
      float h1 = uRes.y * (0.03 + 0.02 * sin(hx1 * 4.2 + 1.0) + 0.008 * sin(hx1 * 11.0)) * n2;
      float h2 = uRes.y * (0.014 + 0.013 * sin(hx2 * 6.0 + 4.0)) * n2;
      float haze = max(textSide, under);
      sky = mix(sky, mix(NAVY, vec3(0.80, 0.90, 0.74), haze), aa(up - h1 - 2.4 * w, w) * skyOn);
      sky = mix(sky, mix(vec3(0.63, 0.86, 0.62), vec3(0.89, 0.95, 0.80), haze), aa(up - h1, w) * skyOn);
      sky = mix(sky, mix(NAVY, vec3(0.76, 0.88, 0.72), haze), aa(up - h2 - 2.4 * w, w) * skyOn);
      sky = mix(sky, mix(vec3(0.47, 0.79, 0.56), vec3(0.84, 0.93, 0.78), haze), aa(up - h2, w) * skyOn);
      col = mix(col, sky, above);
    }
`;

/** Its object as voxels: the nine raised plots, no body. */
export function nutriVoxels(narrow: boolean): { inn: Vox[] } {
  const kit = createKit(narrow, 2014);
  const fly = rgbs(palette.flight);
  const plots = planPieces(kit, 0.9, 0.03, 0.016, (cx, cz) => ((cx + cz) % 2 ? [0.93, 0.69, 0.4] : [0.96, 0.78, 0.5]), fly);
  return { inn: plots.map((v) => ({ ...v, part: "plot" })) };
}

interface Hop {
  y: number;
  vy: number;
  /** Squash on landing, 1 to 0. */
  sq: number;
  /** Seconds before the pointer can make it hop again. */
  cool: number;
  /** Scene time at which the toy makes it jump, or -1. */
  at: number;
}

export const createEra: EraFactory = () => {
  performance.mark(MARKER);
  const copy = site.work.eras.stage.nutri;
  let hole = holes(0);
  let time = 0;
  let joy = 0;
  let speed = 0;
  let lastY = window.scrollY;
  let still = false;
  const hops: Hop[] = CRITTER_STYLE.critters.map(() => ({ y: 0, vy: 0, sq: 0, cool: 0, at: -1 }));

  const era: EraModule = {
    id: "nutri-ventures",
    pose: POSE,
    poseMobile: { yaw: -15, pitch: 25, zoom: 1.05, tz: 0 },
    lead: 0.9,
    glsl: {
      head: HEAD,
      seep: SEEP,
      object: OBJECT,
      alive: ALIVE,
      // The ruled lines go a little hand-drawn as the era seeps in.
      grid: "p + seep * 0.03 * vec2(sin(p.y * 2.3 + 1.0), sin(p.x * 2.1))",
      accGlow: "1.0 - rest",
    },
    uniforms: ["uHole"],
    update(f: EraFrame) {
      still = f.still;
      time = f.time;
      hole = holes(f.still ? 1 : f.w);
      const y = window.scrollY;
      const v = f.dt > 0 ? (y - lastY) / f.dt : 0;
      lastY = y;
      speed = Math.abs(v) > 12000 ? 0 : speed + (v - speed) * 0.35;
      if (Math.abs(speed) <= 4) speed = 0;
      if (joy > 0) joy = Math.max(0, joy - (f.still ? 0 : f.real));
      const moving = joy > 0 || speed !== 0 || hops.some((h) => h.y > 0 || h.vy !== 0 || h.sq > 0 || h.at >= 0);
      // They breathe and the sprouts sway while the era is on stage.
      return f.w > 0.002 && !f.still && (f.quality > 0 || moving);
    },
    upload(gl, at) {
      gl.uniform1fv(at.uHole, hole);
    },
    voxels: nutriVoxels,
    toy(action) {
      if (action !== "jump") return;
      joy = 1.6;
      hops.forEach((h, i) => (h.at = time + (4 - i) * 0.09));
    },
    debug: () => ({ joy, hops: hops.map((h) => +h.y.toFixed(3)), holes: [...hole].map((h) => +h.toFixed(3)) }),
    props(layer) {
      const critters: Critter[] = createCritters(layer);
      const tag = createTag(layer, palette.ink, { bright: palette.acc2, ground: "#fffdf6" });
      return {
        place(cam, view, f, alpha, clear) {
          const s3 = f.stages[2];
          const sinP = Math.sin(cam.pitch);
          const [mx, my] = f.cursor;
          critters.forEach((k, j) => {
            const hop = hops[j];
            const up = upAt(s3, j);
            const c = project(cam, view, k.spec.cell[0] - 1, 0, k.spec.cell[1] - 1);
            const rx = 0.53 * c.s;
            const ry = 0.4 * c.s * sinP;
            const w = 2 * rx;
            const wc = w * 0.88 * k.spec.scale;
            const hc = wc * 1.1;
            const boxH = hc * 1.9;
            // A hop, with a squash on landing: the toy's jump, a quick scroll, or the pointer passing over.
            if (!still && up > 0.9) {
              hop.cool = Math.max(0, hop.cool - f.dt);
              if (hop.at >= 0 && time >= hop.at && hop.y <= 0) {
                hop.vy = 4.6 + j * 0.25;
                hop.at = -1;
              }
              if (hop.y <= 0 && hop.vy <= 0 && hop.cool <= 0) {
                if (Math.abs(speed) > 700 && Math.random() < 0.25) {
                  hop.vy = Math.min(4.4, Math.max(1.6, Math.abs(speed) / 600));
                  hop.cool = 0.5;
                } else if (mx >= 0 && Math.hypot(mx - c.x, my - (c.y - hc * 0.5)) < wc * 0.55) {
                  hop.vy = 3;
                  hop.cool = 0.9;
                }
              }
              if (hop.y > 0 || hop.vy > 0) {
                hop.vy -= 13 * f.dt;
                hop.y += hop.vy * f.dt;
                if (hop.y <= 0) {
                  hop.y = 0;
                  hop.sq = Math.min(1, Math.abs(hop.vy) / 4.5);
                  hop.vy = 0;
                }
              }
              hop.sq = Math.max(0, hop.sq - f.dt * 4.5);
            } else {
              hop.y = 0;
              hop.vy = 0;
              hop.sq = 0;
              if (still) hop.at = -1;
            }
            const breathe = still ? 0 : 0.018 * Math.sin(time * 2.1 + j * 1.7);
            const sqY = 1 + Math.min(0.16, Math.max(-0.1, hop.vy * 0.035)) - 0.2 * hop.sq * Math.sin(Math.PI * hop.sq) + breathe;
            const sqX = 1 / Math.sqrt(sqY);
            const ty = hc + 6 + (-ry * 0.55 - hc - 6) * back(up) - hop.y * c.s;
            k.node.style.width = `${w.toFixed(1)}px`;
            k.node.style.height = `${boxH.toFixed(1)}px`;
            // The box is clipped by the hole's rim, so a creature comes up out of the ground.
            k.node.style.borderRadius = `0 0 50% 50% / 0 0 ${(ry * 1.6).toFixed(1)}px ${(ry * 1.6).toFixed(1)}px`;
            put(k.node, c.x - rx, c.y + ry - boxH, alpha * (up > 0 ? 1 : 0) * clear(c.y + ry));
            k.svg.style.width = `${wc.toFixed(1)}px`;
            k.svg.style.marginLeft = `${((w - wc) / 2).toFixed(1)}px`;
            k.svg.style.transform = `translateY(${(boxH - hc + ty).toFixed(1)}px) scale(${sqX.toFixed(3)},${sqY.toFixed(3)})`;
            // Their eyes follow the pointer (and look ahead in a still frame).
            let ex = 0;
            let ey = 1.2;
            if (!still && mx >= 0) {
              const dx = mx - c.x;
              const dy = my - (c.y - hc * 0.55 + ty);
              const dd = Math.hypot(dx, dy) || 1;
              const r = 4.2 * Math.min(1, dd / 160);
              ex = (dx / dd) * r;
              ey = (dy / dd) * r;
            }
            k.pupils.style.transform = `translate(${ex.toFixed(2)}px,${ey.toFixed(2)}px)`;
            k.node.toggleAttribute("data-joy", joy > 0 || hop.y > 0.05);
          });
          const p = project(cam, view, 1.5, 0, 1.5);
          const awake = critters.filter((_, j) => upAt(s3, j) > 0.5).length;
          tag.set(copy.plot.replace("{n}", String(awake)));
          tag.place(p.x + 22, p.y + 6, alpha * s3 * (f.narrow ? 0 : 1) * clear(p.y + 16), view.width, f.narrow);
        },
        hide() {
          for (const k of critters) put(k.node, 0, 0, 0);
          tag.hide();
        },
        dispose() {
          for (const k of critters) k.node.remove();
          tag.dispose();
        },
      };
    },
  };
  return era;
};
