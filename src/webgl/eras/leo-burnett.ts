/**
 * 07 Leo Burnett: the product shot (spec #28, 4.10). Loaded by the director when its section is near.
 *
 * - Seep: studio light: two soft key pools on the floor (one follows the pointer, as a spotlight), the grid dimming
 *   under them, and a matte cyclorama tone toward the horizon.
 * - Object: the model's turntable (public/models/eras/leo-burnett.glb: a platter with its rim and ticks), the nine
 *   squares its segments; on it a generic trainer or, after the toy, a generic small car, both the model's, cut into
 *   the cubes they fly as.
 * - Alive: scroll turns the table, one turn over the section, only while no hand-over is in flight: at every let-go
 *   and landing it is at angle 0. Starburst stickers pop on at build 0.85.
 * - Toy: "Next product" swaps trainer and car by a 1.2 s voxel morph (wall clock) on the same pool and program, never
 *   while a hand-over is in flight; pressed again, it runs back (each product's cells come and go on the mesh pass as
 *   a hand-over's would). Reduced motion swaps the still at once.
 * - Voxels: nine graphite segments (the orange one orange), the turntable and the product, cut from the model.
 */
import { site } from "@/content/site";
import { put, createTag } from "@/components/eras/props/tag";
import { sticker } from "@/components/eras/props/stickers";
import { dur } from "@/motion/tokens";
import { ERAS } from "@/theme/eras";
import { ALIVE, lin, ss } from "./build";
import { project } from "./camera";
import type { EraFactory, EraFrame, EraModel, EraModule, EraPiece, Vox } from "./types";
import { createKit, fillPair, planPieces, poolSeeds, rgbs, STRIDE, toVox } from "./voxels";

/** The chunk's marker: the e2e suite checks this module is fetched only when its section is near. */
const MARKER = "pk-era-module:leo-burnett";

const palette = ERAS["leo-burnett"];
const TAU = Math.PI * 2;
/** The morph runs this long (wall-clock seconds). */
export const MORPH_SECONDS = 1.2;
/** The model turntable's top, and the segments' on it. */
const TABLE_TOP = 0.076;
const SEG_TOP = 0.086;
/** The still frame's turn. */
const STILL_ANGLE = Math.PI / 6;

/**
 * The table's angle at build `w` and section progress `progress`: one turn over the section, and exactly 0 (a whole
 * turn) once the build is below 0.86, so the table is square whenever a hand-over is in flight (they run below 0.72).
 */
export function tableAngle(w: number, progress: number): number {
  const turn = TAU * ss(0.1, 0.9, progress);
  const whole = turn > Math.PI ? TAU : 0;
  return (whole + (turn - whole) * ss(0.86, 0.98, w)) % TAU;
}

/** The build from which a morph may start and runs at its own pace, and the one by which it has finished (a hand-over starts at `ALIVE`). */
const MORPH_FREE = 0.86;
const MORPH_DONE = 0.74;
/** Below `MORPH_FREE` a morph under way hurries: what is left of it takes this long (wall-clock seconds) at most. */
const MORPH_HURRY = dur[3] / 1000;

/**
 * Steps the morph `x` (0 the trainer, 1 the car) toward `target` by `real` seconds at build `w`. It starts only while
 * the era is built (`MORPH_FREE`). Under way as the build falls toward a hand-over, it hurries, and what is left of it
 * shrinks with the build, so it has finished by `MORPH_DONE` as the visitor scrolls on: it eases out, never snaps.
 * Only a jump past the hand-over's start (`ALIVE`) can leave it to finish at once.
 */
export function stepMorph(x: number, target: number, real: number, w: number): number {
  if (x === target || ((x <= 0 || x >= 1) && w < MORPH_FREE)) return x;
  if (w <= ALIVE) return target;
  const d = Math.sign(target - x);
  const next = x + d * Math.min(Math.abs(target - x), real / (w < MORPH_FREE ? MORPH_HURRY : MORPH_SECONDS));
  const room = lin(MORPH_DONE, MORPH_FREE, w);
  return Math.abs(target - next) > room ? target - d * room : next;
}

const HEAD = /* glsl */ `
uniform float uAng;
const vec3 YEL = vec3(1.0, 0.902, 0.0), CYC = vec3(0.115, 0.113, 0.11);
`;

/**
 * Two key pools on the floor (one follows the pointer), the grid dimming under them, and the floor going to a matte
 * studio cyclorama toward the horizon. (No comments in the GLSL: they would ship.)
 */
const SEEP = /* glsl */ `
    vec2 ka = p - vec2(-2.4, -1.4), kb = p - mix(vec2(2.6, 1.8), uPtr.xy, uPtr.z);
    float key = min(exp(-dot(ka, ka) / 6.0) + exp(-dot(kb, kb) / 3.5), 1.0);
    pkPaint(mix(CYC, vec3(0.25, 0.24, 0.225), key), key * 0.85 * seep * deco * flr * dark);
    pkPaint(vec3(1.0, 0.96, 0.55), key * 0.5 * seep * deco * flr * lite);
    col += YEL * 0.05 * seep * exp(-r2 / 40.0) * dark * deco * flr;
    float cy = max(smoothstep(7.0, 22.0, vd) * flr, above);
    pkPaint(CYC * (1.0 + 0.5 * smoothstep(30.0, 6.0, vd) * flr), cy * seep * (1.0 - 0.6 * textSide) * (1.0 - 0.8 * under) * dark);
`;

/**
 * On the model's turntable, its nine segments: thin graphite tiles (the plan's pieces, the orange one orange) that turn
 * with it, lit by the key that follows the pointer. (No comments in the GLSL: they would ship.)
 */
const OBJECT = /* glsl */ `
    vec2 tp = pkPlaneAt(rf, ${SEG_TOP}), tl = rot2(uAng) * tp, sc = floor(tl + 1.5), sf = fract(tl + 1.5) - 0.5;
    vec2 wp = pkPlaneAt(rf, ${TABLE_TOP}), wl = rot2(uAng) * wp, wf = fract(wl + 1.5) - 0.5;
    float onTop = step(max(abs(tl.x), abs(tl.y)), 1.5) * step(max(abs(sf.x), abs(sf.y)), 0.43) * pkPresent(tp, uVin, uVout);
    float onSide = (1.0 - onTop) * step(max(abs(wl.x), abs(wl.y)), 1.5) * step(max(abs(wf.x), abs(wf.y)), 0.43) * pkPresent(wp, uVin, uVout);
    if (rest > 0.0005 && onTop + onSide > 0.5) {
      vec3 c = mix(vec3(0.14, 0.14, 0.15), ACC, step(sc.x, 0.5) * step(1.5, sc.y) * onTop + step(floor(wl + 1.5).x, 0.5) * step(1.5, floor(wl + 1.5).y) * onSide);
      vec2 kq = tp - mix(vec2(2.8, 1.6), uPtr.xy, uPtr.z), gv = abs(fract(tl * 5.0) - 0.5);
      c *= onTop > 0.5 ? (0.95 + 0.3 * exp(-dot(kq, kq) / 4.0)) * (1.0 - 0.1 * aa(0.5 - max(gv.x, gv.y) - 0.04, px * 5.0)) : 0.5;
      col = mix(col, c, deco);
      zHit = onTop > 0.5 ? dot(vec3(tp.x, ${SEG_TOP}, tp.y) - uCam, uF) : dot(vec3(wp.x, ${TABLE_TOP}, wp.y) - uCam, uF);
    }
`;

/** Splits the largest pieces in two along their longest side until there are `n`: still cut from the same product. */
/** The model's parts the mesh pass draws, in this order: the turntable, the trainer, the car and its wheels. */
const DRAW = ["turntable", "trainer", "car", "wheel fl", "wheel fr", "wheel rl", "wheel rr"] as const;

/**
 * Its two objects (the trainer on the table, the car on it): the nine segments, and, with the model cut, the turntable
 * and the product, the same number of pieces either way (144, or 28 below 900 px), so the morph flies every piece of
 * one into a piece of the other and every hand-over cube lands as a piece of the table or the product. Product pieces
 * come after the turntable's, in angle order.
 */
export function leoBurnettVoxels(narrow: boolean, cut?: readonly EraPiece[][]): [Vox[], Vox[]] {
  const kit = createKit(narrow, 2010);
  const fly = rgbs(palette.flight);
  const segs = planPieces(kit, 0.86, SEG_TOP - TABLE_TOP, (SEG_TOP + TABLE_TOP) / 2, () => [0.17, 0.17, 0.18], fly).map((x) => ({ ...x, part: "table segment" }));
  if (!cut) return [segs, segs];
  const angle = (x: Vox) => Math.atan2(x.p[2], x.p[0]);
  const table = toVox(cut[0], kit, fly);
  return [cut[1], cut[2]].map((product) => [...segs, ...table, ...toVox(product, kit, fly).sort((a, b) => angle(a) - angle(b))]) as [Vox[], Vox[]];
}

/** Its model: what the mesh pass draws, and what is cut into pieces (types.ts `EraModel`). */
export const MODEL: EraModel = {
  name: "leo-burnett",
  draw: DRAW,
  cut: [
    { parts: ["turntable"], count: [72, 26] },
    { parts: ["trainer"], count: [144, 28] },
    { parts: ["car", "wheel fl", "wheel fr", "wheel rl", "wheel rr"], count: [144, 28] },
  ],
};

export const createEra: EraFactory = () => {
  performance.mark(MARKER);
  const copy = site.work.eras.stage.leo;
  let angle = 0;
  // The toy may have been pressed before this module arrived: start from the button's state.
  let target = document.getElementById("toy-leo-burnett")?.dataset.state === "car" ? 1 : 0;
  let x = target;
  let takes = 1;
  let narrow = false;
  let stick = 0;
  const pair = new Float32Array(216 * STRIDE);
  const seeds = poolSeeds(216);
  const pose = new Float32Array(DRAW.length * 16);
  const gate = new Float32Array(DRAW.length * 2).map((_, i) => (i % 2 ? 0 : 1));

  const era: EraModule = {
    id: "leo-burnett",
    pose: { yaw: -30, pitch: 22, zoom: 0.97, tz: 0, tx: 0.73, ty: -0.1 },
    poseMobile: { yaw: -30, pitch: 28, zoom: 0.99, tz: 0, tx: 0.12, ty: -0.03 },
    glsl: { head: HEAD, seep: SEEP, object: OBJECT, alive: "", take: "step(box, 1.5) * pkPresent(p, uVin, uVout)", accGlow: "1.0 - rest * 0.8" },
    uniforms: ["uAng"],
    get variant() {
      return x < 0.5 ? "" : ":car";
    },
    update(f: EraFrame) {
      narrow = f.narrow;
      const before = x;
      x = f.still ? target : stepMorph(x, target, f.real, f.w);
      angle = f.still ? STILL_ANGLE : tableAngle(f.w, f.progress);
      stick = f.still ? 1 : lin(0.85, 0.93, f.w);
      return (f.w > 0.002 && !f.still && f.quality > 0) || x !== before;
    },
    upload(gl, at) {
      gl.uniform1f(at.uAng, angle);
    },
    voxels: (n, cut) => ({ inn: leoBurnettVoxels(n, cut)[x < 0.5 ? 0 : 1] }),
    model: MODEL,
    meshPose() {
      // Everything turns with the table.
      const c = Math.cos(angle);
      const sn = Math.sin(angle);
      for (let i = 0; i < DRAW.length; i++) pose.set([c, 0, sn, 0, 0, 1, 0, 0, -sn, 0, c, 0, 0, 0, 0, 1], i * 16);
      return pose;
    },
    meshGate() {
      // Mid-morph, each cell shows the product leaving until it lets go and the one arriving once it has landed.
      gate.set([1, x], 2);
      for (let i = 2; i < DRAW.length; i++) gate.set([x, 0], i * 2);
      return gate;
    },
    toy(action) {
      target = action === "car" ? 1 : 0;
      takes++;
    },
    // Mid-morph the product's cubes fly from the trainer to the car (or back), turned with the table: a pair, at `h = x`.
    // The director hands over the model's cut every frame, so the cubes fly whether or not a hand-over has loaded it.
    burst(cut) {
      if (x <= 0 || x >= 1 || !cut) return { data: pair, count: 0 };
      const [a, b] = leoBurnettVoxels(narrow, cut);
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const turn = (v: Vox): Vox => ({ ...v, p: [c * v.p[0] - s * v.p[2], v.p[1], s * v.p[0] + c * v.p[2]] });
      const from = a.findIndex((v) => v.part === "trainer");
      if (from < 0) return { data: pair, count: 0 };
      const A = a.slice(from).map(turn);
      fillPair(A, b.slice(from).map(turn), A.map((_, i) => [i, i] as [number, number]), seeds, pair);
      return { data: pair, count: A.length, h: x };
    },
    debug: () => ({ morph: x, target, angle, product: x < 0.5 ? "trainer" : "car", stickers: stick }),
    props(layer) {
      const tag = createTag(layer, palette.acc);
      const stickers = copy.stickers.map((word, i) => {
        const node = document.createElement("div");
        node.className = "pk-sticker";
        node.innerHTML = sticker(word, i ? palette.acc : palette.acc2, i ? palette.tint : palette.ink);
        layer.append(node);
        return node;
      });
      return {
        place(cam, view, f, alpha, clear) {
          const at = [project(cam, view, 1.9, 1.15, -1.7), project(cam, view, -2.3, 0.55, 0.4)];
          stickers.forEach((node, i) => {
            const size = (i ? 0.8 : 0.95) * at[i].s;
            const pop = ss(0, 1, lin(i * 0.25, 0.6 + i * 0.25, stick));
            node.style.width = node.style.height = `${size.toFixed(1)}px`;
            (node.firstElementChild as HTMLElement).style.transform = `scale(${(pop * (1 + 0.25 * Math.sin(Math.PI * pop))).toFixed(3)}) rotate(${i ? 10 : -8}deg)`;
            put(node, at[i].x - size / 2, at[i].y - size / 2, alpha * (pop > 0 ? 1 : 0) * clear(at[i].y));
          });
          const p = project(cam, view, 2.3, 0, 0.4);
          const deg = Math.round((angle * 180) / Math.PI) % 360;
          tag.set(copy.table.replace("{n}", String(takes).padStart(2, "0")).replace("{deg}", String(deg).padStart(3, "0")));
          tag.place(p.x + 12, p.y, alpha * f.stages[2] * (f.narrow ? 0 : 1), view.width, false);
        },
        hide() {
          for (const n of stickers) put(n, 0, 0, 0);
          tag.hide();
        },
        dispose() {
          for (const n of stickers) n.remove();
          tag.dispose();
        },
      };
    },
  };
  return era;
};
