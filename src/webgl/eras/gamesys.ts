/**
 * 04 Gamesys: the jackpot (spec #28, 4.7). Loaded by the director when its section is near.
 *
 * - Seep: red light; bulbs come on at the grid's crossings, one after another round the plan; a sunburst grows out
 *   along the floor.
 * - Object: the nine squares land as blank tiles, flip over into ivory reel faces in a wave from the orange cell, and
 *   close up into three reel strips in the cabinet's window.
 * - Alive: the three reels run and settle, with overshoot, on three orange pixels; scrolling inside the era nudges
 *   them, and they come back to the line. Five glossy symbols of our own: orange pixel, diamond, star, ring, bars.
 * - Pointer: bulbs near it flare.
 * - Toy: "Spin": the reels kick back, run (blurred) and land on the line with a small overshoot; the bulbs flash, a
 *   sheen sweeps the glass, the three pixels are boxed in red and white, and the win pays out of them (they empty, and
 *   fill again as the flash fades) in red and ivory cubes (40, or 18 below 900 px), thrown, bouncing once, gone in
 *   about 2 s, on their own instance buffer. The page's only reward burst; off at Q1 and under reduced
 *   motion, and only ever from the toy.
 * - The cabinet is the model's (public/models/eras/gamesys.glb): a red lacquer and chrome frame round the reels with
 *   a button deck, 20 bulbs on the ring at ±2.5, and a lever (its housing apart) that Spin pulls.
 * - Voxels: nine raised tiles (blank as they land, turned over as they leave), the 20 bulbs (round, each a single
 *   piece that splits in the air), and the cabinet, lever and housing cut from the model.
 */
import { site } from "@/content/site";
import { createTag } from "@/components/eras/props/tag";
import { CREDITS_START, CREDITS_WIN } from "@/components/eras/toys/logic";
import { bezier, dur, ease } from "@/motion/tokens";
import { ERAS, hexToRgb } from "@/theme/eras";
import { lin, ss } from "./build";
import { project } from "./camera";
import type { EraFactory, EraFrame, EraModel, EraModule, EraPiece, V3, Vox } from "./types";
import { createKit, planPieces, rgbs, STRIDE, toVox } from "./voxels";

/** The chunk's marker: the e2e suite checks this module is fetched only when its section is near. */
const MARKER = "pk-era-module:gamesys";

const palette = ERAS.gamesys;
const v3 = (c: readonly number[]) => `vec3(${c.map((x) => x.toFixed(4)).join(", ")})`;
const RED = hexToRgb(palette.acc);
const IVORY = hexToRgb(palette.acc2);
/** The tag's bright text: the red lifted to read as small text on the era's ground (5.9:1). */
const TAG_RED = "#ff4a40";

/* ------------------------------------------------------------------ the reels */

/** Rows each reel runs as the era arrives, and as Spin sets it going: every one a multiple of five symbols. */
const ARRIVE = [4, 13, 18];
const SPIN = [10, 15, 20];
/** Each reel stops after this long (wall-clock seconds); the last one with the toy's own win, at 1.4 s. */
export const SPIN_SECONDS = [0.8, 1.1, 1.4];
/** Symbols on a reel: the orange pixel, then four others. A reel is on the line when its offset is a multiple of 5. */
export const SYMBOLS = 5;
/** A nudge from scrolling rests on a multiple of ten rows, which is a multiple of five on every reel's gearing. */
const NUDGE_REST = 10;

/** Overshoot, then settle (easeOutBack): it leaves at `BACK_SPEED` times its mean pace and peaks 10% past 1 at 0.58. */
const back = (x: number) => {
  const t = Math.min(1, Math.max(0, x)) - 1;
  return 1 + 2.70158 * t * t * t + 1.70158 * t * t;
};
const BACK_SPEED = 4.70158;

/** The wind-up before Spin lets a reel go: it kicks back this far (rows), over `dur[1]`. */
const KICK = 0.3;
const KICK_SECONDS = dur[1] / 1000;
/** A reel lands over this long (seconds) of its spin, as it does over `ARRIVE_LAND` of its run in. */
const LAND_SECONDS = dur[3] / 1000;
const ARRIVE_LAND = 0.35;

/**
 * How far a reel that runs `rows` has gone at `x` (0..1) of its run: at a steady pace, then over the last `land` of it
 * onto the line on `back`, at the pace it ran, so it overshoots by a fraction of a row (a tenth of what it lands over,
 * never half a row: no symbol rolls back onto the line) and springs back, landing exactly on `rows`.
 */
export function reelRun(rows: number, x: number, land: number): number {
  // `near`: the rows it lands over, at the pace it ran (`back` leaves at BACK_SPEED times its mean).
  const near = (rows * land) / (BACK_SPEED * (1 - land) + land);
  const t = lin(1 - land, 1, x);
  return t > 0 ? rows - near + near * back(t) : (near * BACK_SPEED * x) / land;
}

/**
 * Rows a Spin has still to run on reel `i`, `spin` seconds in: a kick back, a steady run, a landing on the line, and 0
 * from `SPIN_SECONDS[i]` on.
 */
function spinLeft(i: number, spin: number): number {
  const run = SPIN_SECONDS[i] - KICK_SECONDS;
  const rows = SPIN[i] + KICK;
  return spin < KICK_SECONDS ? SPIN[i] + KICK * bezier(ease.out, spin / KICK_SECONDS) : rows - reelRun(rows, (spin - KICK_SECONDS) / run, LAND_SECONDS / run);
}

/**
 * The three reels' offsets (in rows): run in as the era is built (`settle`, 0..1), spun by the toy (`spin` seconds
 * since Spin, or below 0), and nudged by scrolling (`nudge`, in rows of the first reel). Every motion runs forward and
 * lands with a small overshoot and a spring back: none rolls a symbol back past the line.
 */
export function reelOffsets(settle: number, spin: number, nudge: number): [number, number, number] {
  return [0, 1, 2].map(
    (i) => ARRIVE[i] - reelRun(ARRIVE[i], lin(0, 0.62 + 0.19 * i, settle), ARRIVE_LAND) + (spin >= 0 ? spinLeft(i, spin) : 0) + nudge * (1 + 0.5 * i),
  ) as [number, number, number];
}

/** The symbol in row `row` of column `col` (0 the orange pixel), as the shader draws it. */
export function symbolAt(row: number, col: number): number {
  const r5 = (((row - 1) % SYMBOLS) + SYMBOLS) % SYMBOLS;
  return r5 === 0 ? 0 : 1 + ((r5 + col) % 4);
}

/** The symbol on the pay line (the middle row) of a reel at `offset`. */
export const onLine = (offset: number, col: number) => symbolAt(Math.floor(1.5 + offset), col);

/**
 * A scroll nudge: kicked on by the scroll's speed, and eased on to the next rest once the page is still (back only to
 * one a hair behind it: a reel never rolls back a symbol). Returns the new nudge, back at 0 once it has settled (a
 * whole number of turns is the same picture).
 */
export function stepNudge(nudge: number, speed: number, dt: number): number {
  let n = nudge + (Math.abs(speed) * dt) / 110;
  const rest = Math.ceil(n / NUDGE_REST - 0.02) * NUDGE_REST;
  if (Math.abs(speed) < 60) n += (rest - n) * (1 - Math.exp(-dt / 0.22));
  return Math.abs(n - rest) > 0.004 ? n : 0;
}

/* ------------------------------------------------------------------ the win */

interface Coin {
  p: [number, number, number];
  v: [number, number, number];
  s: number;
  life: number;
  t: number;
  c: readonly number[];
  seed: readonly number[];
}

/** The win: red and ivory cubes paid out of the three orange pixels on the line (which empty as they go). */
export const BURST = { wide: 40, narrow: 18 } as const;

function throwCoins(narrow: boolean, r = Math.random): Coin[] {
  return Array.from({ length: narrow ? BURST.narrow : BURST.wide }, (_, i) => {
    const a = r() * Math.PI * 2;
    const speed = 0.7 + 2.3 * r();
    return {
      p: [(i % 3) - 1 + (r() - 0.5) * 0.3, 0.12, (r() - 0.5) * 0.3],
      v: [Math.cos(a) * speed, 4.5 + 3.5 * r(), Math.sin(a) * speed],
      s: 0.13 + 0.09 * r(),
      life: 1.4 + 0.7 * r(),
      t: 0,
      c: r() < 0.6 ? RED : IVORY,
      seed: [r(), r(), r(), r()],
    };
  });
}

/**
 * Steps the coins (wall-clock seconds): whole from the first frame (they leave the line's pixels, never grow out of
 * nothing), they fall, bounce once off the floor, and shrink away at the end of their life.
 */
function stepCoins(coins: Coin[], dt: number, out: Float32Array): number {
  let n = 0;
  for (const k of coins) {
    k.t += dt;
    if (k.t >= k.life) continue;
    k.v[1] -= 13 * dt;
    for (let i = 0; i < 3; i++) k.p[i] += k.v[i] * dt;
    if (k.p[1] < k.s / 2 && k.v[1] < 0) {
      k.p[1] = k.s / 2;
      k.v[1] *= -0.42;
      k.v[0] *= 0.6;
      k.v[2] *= 0.6;
    }
    const s = k.s * (1 - ss(k.life - 0.4, k.life, k.t));
    const o = n++ * STRIDE;
    out.set(k.p, o);
    out[o + 3] = out[o + 4] = out[o + 5] = s;
    out.set(k.c, o + 12);
    out.set(k.seed, o + 24);
  }
  return n;
}

/* ------------------------------------------------------------------ GLSL */

/**
 * Our own five symbols, glossy: a lit top, a darker rim, a highlight and a crisp dark outline. The orange pixel, a
 * diamond, a star, a ring and bars, on ivory reels.
 */
const HEAD = /* glsl */ `
uniform vec3 uReel, uSpd;
uniform vec2 uWin;
const vec3 RED = ${v3(RED)}, IVORY = ${v3(IVORY)}, DEEP = vec3(0.3, 0.03, 0.03), WARM = vec3(1.0, 0.86, 0.66);
vec4 gsGloss(vec3 c, float d, vec2 l, float w){
  float k = aa(d, w);
  vec3 s = mix(c * (1.12 - 1.1 * l.y), c * 0.55, smoothstep(-0.06, 0.0, d));
  s = mix(s, vec3(1.0), 0.75 * aa(length((l - vec2(-0.07, -0.12)) * vec2(1.0, 2.0)) - 0.07, w) * aa(d + 0.03, w));
  return vec4(mix(vec3(0.1, 0.03, 0.03), s, k), aa(d - 0.02, w));
}
vec4 gsSymbol(float id, vec2 l, float w){
  if (id < 0.5) return gsGloss(ACC, sdRound(l, vec2(0.21), 0.05), l, w);
  if (id < 1.5) return gsGloss(vec3(0.16, 0.62, 1.0) * (l.y > 0.0 ? 0.78 : 1.0), (abs(l.x) + abs(l.y) * 0.8 - 0.3) * 0.75, l, w);
  if (id < 2.5) return gsGloss(vec3(1.0, 0.77, 0.2), sdStar(vec2(l.x, -l.y), 0.31, 0.45), l, w);
  if (id < 3.5) return gsGloss(vec3(0.12, 0.78, 0.45), abs(length(l) - 0.19) - 0.07, l, w);
  return gsGloss(vec3(0.24, 0.25, 0.29), max(min(min(abs(l.y + 0.17), abs(l.y)), abs(l.y - 0.17)) - 0.055, abs(l.x) - 0.26), l, w);
}
`;

/**
 * A sunburst on the floor, growing out from the plan, and bulbs at the grid's crossings: the ring's chase warm white
 * over red, the rest twinkle red beyond it; all flash on a win and flare by the pointer. The ring's bulbs are the
 * object's cubes, lit once they have landed; the rest come on outward with the seep. No bulb sits bright behind text:
 * they go beside the column (from 900 px) and under a run of text (phones), as Nutri-Ventures' sprouts do.
 */
const SEEP = /* glsl */ `
    float wedge = smoothstep(-0.2, 0.2, sin(atan(p.y, p.x) * 14.0 + uTime * 0.12));
    float reach = seep * 24.0;
    col += mix(DEEP, RED, 0.35) * wedge * smoothstep(2.4, 4.2, r) * (1.0 - smoothstep(reach * 0.55, reach, r)) * exp(-r * 0.05) * 0.3 * dark * deco * flr;
    col += (RED * 0.07 + WARM * 0.02) * seep * exp(-r2 / 70.0) * dark * deco * flr * (1.0 + 0.6 * uWin.x);
    vec2 node = round(p - 0.5) + 0.5, dn = p - node; float nb = max(abs(node.x), abs(node.y));
    float per = node.y <= -2.49 ? node.x + 2.5 : node.x >= 2.49 ? 5.0 + node.y + 2.5 : node.y >= 2.49 ? 10.0 + 2.5 - node.x : 15.0 + 2.5 - node.y;
    float onRing = step(abs(nb - 2.5), 0.01);
    float far = step(0.5, onRing + step(abs(mod(node.x - 1.5, 3.0)), 0.01) * step(abs(mod(node.y - 1.5, 3.0)), 0.01) * step(3.0, nb));
    float chase = step(0.5, fract(per * 0.5 + floor(uTime * 2.6) * 0.5));
    float tw = mix(0.3 + 0.7 * step(0.6, fract(hash(node) * 7.0 + uTime * 0.7)), mix(0.45, 1.0, chase), onRing);
    tw = mix(tw, 0.5 + 0.5 * step(0.5, fract(uTime * 6.0)), uWin.x);
    tw = max(tw, exp(-dot(node - uPtr.xy, node - uPtr.xy) / 2.5) * uPtr.z);
    float lit = onRing > 0.5 ? pkPresent(node, uVin, uVout) : smoothstep(0.0, 0.25, seep * 26.0 - length(node));
    float dnl = length(dn);
    float bdeco = deco * (1.0 - 0.85 * textSide) * (1.0 - under);
    vec3 bulbC = mix(RED, WARM, max(onRing * chase, uWin.x));
    float bfog = exp(-vd * 0.03);
    pkPaint(mix(bulbC, vec3(1.0), 0.45 * tw), aa(dnl - 0.085, px) * far * (1.0 - onRing) * lit * bfog * bdeco * flr);
    col += bulbC * exp(-dnl * dnl / 0.035) * 0.55 * tw * far * lit * bfog * dark * bdeco * flr;
`;

/**
 * The nine squares land as blank tiles (the plan's squares as they were), then flip over into ivory reel faces in a
 * wave from the orange cell, and close up into three reel strips in the cabinet's window: a drum's shading, the
 * dividers' shade at the sides, symbols blurred while they run, a sheen across the glass that sweeps on a win and now
 * and then. Once the reels rest on the line, the three pixels on it are boxed in a dark line, red and white in a win.
 */
const OBJECT = /* glsl */ `
    float hT = 0.06 * step(0.0005, rest);
    vec2 gp = pkPlaneAt(rf, hT), gc = clamp(floor(gp + 1.5), 0.0, 2.0);
    float fk = clamp(smoothstep(0.72, 0.88, uW) * 2.5 - (gc.x + 2.0 - gc.y) * 0.36, 0.0, 1.0);
    float fm = smoothstep(0.9, 0.97, uW) * step(0.999, fk), cr = 0.07 * (1.0 - fm);
    vec2 hs = vec2(mix(0.42, 0.47, fm), mix(0.42, 0.5, fm));
    float gTop = step(max(abs(gp.x), abs(gp.y)), 1.5) * step(sdRound(gp + 1.5 - gc - 0.5, hs, cr), 0.0) * step(0.001, hT);
    float gWall = (1.0 - gTop) * step(box, 1.5) * step(sdRound(f - 0.5, hs, cr), 0.0) * step(0.001, hT) * pkPresent(p, uVin, uVout);
    if (gTop > 0.5) { p = gp; ci = gc; f = gp + 1.5 - gc; box = max(abs(gp.x), abs(gp.y)); isAcc = step(ci.x, 0.5) * step(1.5, ci.y); if (pkPresent(gp, uVin, uVout) > 0.5) zHit = dot(vec3(gp.x, hT, gp.y) - uCam, uF); }
    col = mix(col, mix(vec3(0.12, 0.03, 0.03), ACC * 0.55, isAcc) * (abs(f.x - 0.5) > abs(f.y - 0.5) ? 0.63 : 0.42), gWall * deco);
    if (gTop > 0.5 && pkPresent(p, uVin, uVout) > 0.5) {
      float off = ci.x < 0.5 ? uReel.x : ci.x < 1.5 ? uReel.y : uReel.z;
      float spd = ci.x < 0.5 ? uSpd.x : ci.x < 1.5 ? uSpd.y : uSpd.z;
      vec2 l0 = f - 0.5, l = l0; float row, cs = -1.0, w = px * 1.2;
      if (fk < 0.999) { cs = cos(fk * PI); row = ci.y + floor(off + 0.5); l.y /= max(abs(cs), 0.05); }
      else { float vv = p.y + 1.5 + off; row = floor(vv); l = vec2(l0.x, fract(vv) - 0.5); }
      float td = fm > 0.0 ? -1.0 : sdRound(l, vec2(0.42), 0.07);
      vec3 c = col;
      if (abs(l.y) < 0.5) {
        float drum = 0.6 + 0.4 * cos(clamp(p.y / 1.5, -1.0, 1.0) * 1.2);
        if (cs > 0.0) {
          float mm = 0.5 - max(abs(l.x), abs(l.y)); float s_ = smoothstep(0.06, 0.06 + w, mm), o_ = s_ * (1.0 - smoothstep(0.10, 0.10 + w, mm));
          c = mix(col, ink, s_ * occ * 0.16 + o_ * 0.3); c = mix(c, ACC, s_ * isAcc * 0.8);
        } else {
          float r5 = mod(row - 1.0, 5.0), id = r5 < 0.5 ? 0.0 : 1.0 + mod(r5 + ci.x, 4.0);
          float bl = min(abs(spd) * 0.09, 2.5);
          vec3 face = IVORY * drum * mix(0.7, 1.0, smoothstep(0.0, 0.09, hs.x - abs(l0.x)));
          vec4 s = gsSymbol(id, vec2(l.x, l.y / (1.0 + bl)), w * (1.0 + 1.5 * bl));
          float pay = step(abs(p.y), 0.5) * uWin.y * fm;
          face = mix(face, s.rgb * (0.45 + 0.55 * drum), s.a / (1.0 + bl) * (1.0 - 0.7 * pay * uWin.x * step(id, 0.5)));
          float bx = sdRound(l0, vec2(0.43, 0.45), 0.08);
          float fl = uWin.x * (0.6 + 0.4 * step(0.5, fract(uTime * 6.0)));
          face += RED * exp(-bx * bx / 0.005) * 0.8 * pay * fl;
          face = mix(face, mix(vec3(0.3, 0.05, 0.04), mix(RED, vec3(1.0), 0.5 * fl), min(1.0, uWin.x * 3.0)), aa(abs(bx + 0.02) - 0.014 - 0.01 * uWin.x, w) * pay);
          float sw = p.x * 0.55 + p.y, sweep = mix(-3.2, 3.2, clamp(fract(uTime / 9.0) * 6.0, 0.0, 1.0));
          face += vec3(0.1) * (1.0 - smoothstep(0.0, 0.3, abs(sw + 1.1))) + vec3(0.3) * (1.0 - smoothstep(0.0, 0.22, abs(sw - sweep))) + vec3(0.35) * (1.0 - smoothstep(0.0, 0.3, abs(sw - mix(3.2, -3.2, uWin.x)))) * step(0.001, uWin.x);
          c = mix(col, face, aa(td, w));
        }
        c += INK * (1.0 - abs(cs)) * 0.22 * aa(td, w);
      }
      col = mix(col, c, deco);
    }
`;

/**
 * Its object as voxels: the nine raised tiles, the ring's 20 bulbs (blobs, each gated at its crossing, as the model's
 * are), and the model's bezel and lever (the lever gated as a whole, at its pivot) cut into the rest.
 */
export function gamesysVoxels(narrow: boolean, cut?: readonly EraPiece[][]): { inn: Vox[]; out: Vox[] } {
  const kit = createKit(narrow, 2015);
  const fly = rgbs(palette.flight);
  const nodes: [number, number][] = [];
  for (let a = -2.5; a <= 2.5; a++) for (let b = -2.5; b <= 2.5; b++) if (Math.max(Math.abs(a), Math.abs(b)) === 2.5) nodes.push([a, b]);
  const bulbs = nodes.map(([x, z]): Vox => ({ p: [x, 0.07, z], s: [0.18, 0.14, 0.18], c: [1, 0.95, 0.87], f: kit.pick(fly), part: "bulb", k: "blob", at: [x, z] }));
  const model = cut ? [...toVox(cut[0], kit, fly), ...toVox(cut[1], kit, fly)] : [];
  // The tiles land blank, as the plan's squares were, and leave turned over, as the reels' ivory.
  const tiles = (c: V3) => planPieces(kit, 0.84, 0.06, 0.03, () => c, fly).map((v) => ({ ...v, part: "tile" }));
  return { inn: [...tiles([0.22, 0.22, 0.24]), ...bulbs, ...model], out: [...tiles([...IVORY]), ...bulbs, ...model] };
}

/** The lever's pivot: it turns about x through it, and is gated there as a whole. */
const LEVER: [number, number, number] = [3.15, 0.3, 0];

/** Its model: what the mesh pass draws, and what is cut into pieces (types.ts `EraModel`). */
export const MODEL: EraModel = {
  name: "gamesys",
  draw: ["bezel", "bulbs", "lever", "housing"],
  cut: [{ parts: ["bezel"], count: [184, 30] }, { parts: ["lever", "housing"], count: [12, 4] }],
  gates: { bulbs: "crossing", lever: [LEVER[0], LEVER[2]] },
  glow: { bulbs: 1 },
};

export const createEra: EraFactory = () => {
  performance.mark(MARKER);
  const copy = site.work.eras.stage.gamesys;
  let reel: [number, number, number] = [0, 0, 0];
  /** Each reel's speed, rows a second: the symbols blur while they run. */
  let spd: [number, number, number] = [0, 0, 0];
  /** Seconds since Spin (wall clock), or -1. */
  let spin = -1;
  /** The win's flash, 1 to 0 over 2.6 s. */
  let win = 0;
  let wins = 0;
  let pay = 0;
  let nudge = 0;
  let speed = 0;
  let lastY = window.scrollY;
  let alive = 0;
  let coins: Coin[] = [];
  let thrown = 0;
  let narrow = false;
  let burstOn = true;
  const burst = new Float32Array(BURST.wide * STRIDE);
  const pose = new Float32Array(64).map((_, i) => ((i % 16) % 5 === 0 ? 1 : 0));

  const era: EraModule = {
    id: "gamesys",
    pose: { yaw: -12, pitch: 46, zoom: 0.86, tz: 0, tx: 1.24, ty: -0.07 },
    poseMobile: { yaw: -12, pitch: 46, zoom: 0.84, tz: 0, tx: 0.59, ty: 0.01 },
    tail: 0.8,
    glsl: { head: HEAD, seep: SEEP, object: OBJECT, alive: "", take: "step(box, 1.5) * pkPresent(p, uVin, uVout)" },
    uniforms: ["uReel", "uSpd", "uWin"],
    update(f: EraFrame) {
      let more = false;
      narrow = f.narrow;
      burstOn = f.quality === 2 && !f.still;
      // The scroll's speed (px/s), eased: a quick scroll inside the era nudges the reels.
      const y = window.scrollY;
      const v = f.dt > 0 ? (y - lastY) / f.dt : 0;
      lastY = y;
      speed = Math.abs(v) > 12000 ? 0 : speed + (v - speed) * 0.35;
      if (Math.abs(speed) > 4) more = true;
      else speed = 0;
      if (spin >= 0) {
        spin += f.real;
        more = true;
        if (spin > SPIN_SECONDS[2] + 0.05) spin = -1;
      }
      if (win > 0) {
        win = Math.max(0, win - f.real / 2.6);
        more = true;
      }
      if (!f.still && f.w > 0.99) {
        nudge = stepNudge(nudge, speed, f.dt);
        if (nudge !== 0) more = true;
      } else nudge = 0;
      const settle = f.still ? 1 : ss(0.86, 1, f.w);
      const next = reelOffsets(settle, spin, nudge);
      spd = f.real > 0 && !f.still ? (next.map((o, i) => (o - reel[i]) / f.real) as typeof spd) : [0, 0, 0];
      reel = next;
      pay = settle > 0.985 && spin < 0 && nudge === 0 ? 1 : 0;
      alive = f.stages[2];
      // The win runs on the wall clock: gone in about two seconds, however the frames fall.
      thrown = burstOn ? stepCoins(coins, Math.min(0.1, f.real), burst) : 0;
      coins = coins.filter((k) => k.t < k.life);
      if (!burstOn) coins = [];
      if (thrown) more = true;
      // The bulbs chase and the sunburst turns while the era is on stage.
      return (f.w > 0.002 && !f.still && f.quality > 0) || more;
    },
    upload(gl, at) {
      gl.uniform3f(at.uReel, reel[0], reel[1], reel[2]);
      gl.uniform3f(at.uSpd, spd[0], spd[1], spd[2]);
      gl.uniform2f(at.uWin, win, pay);
    },
    voxels: gamesysVoxels,
    model: MODEL,
    meshPose() {
      // Spin pulls the lever down and lets it spring back.
      const a = spin >= 0 ? 0.9 * Math.sin(Math.PI * Math.min(1, spin / 0.5)) : 0;
      const c = Math.cos(a);
      const sn = Math.sin(a);
      const [, py, pz] = LEVER;
      pose.set([1, 0, 0, 0, 0, c, sn, 0, 0, -sn, c, 0, 0, py - c * py + sn * pz, pz - sn * py - c * pz, 1], 32);
      return pose;
    },
    meshPulse() {
      // The ring's chase (the floor's, 2.6 beats a second) dims and lifts the bulbs; a win's flash fills them.
      const beat = Math.floor((performance.now() / 1000) * 2.6) % 2;
      return Math.min(1, 0.72 + 0.28 * beat + win * 0.5);
    },
    toy(action) {
      if (action === "spin") spin = 0;
      else if (action === "win") {
        spin = -1;
        wins++;
        // Under reduced motion the win shows at once: no flash, no cubes.
        win = burstOn ? 1 : 0;
        if (burstOn) coins = throwCoins(narrow);
      }
    },
    burst: () => ({ data: burst, count: thrown }),
    debug: () => ({ reel, line: reel.map((o, i) => onLine(o, i)), spin, pay, wins, burst: thrown, coins: coins.length }),
    props(layer) {
      const tag = createTag(layer, palette.acc2, { bright: TAG_RED, ground: palette.tint });
      return {
        place(cam, view, f, a, clear) {
          const p = project(cam, view, 1.56, 0, 0);
          const credits = String(CREDITS_START + wins * CREDITS_WIN).padStart(3, "0");
          tag.set(pay ? copy.paid.replace("{credits}", credits) : spin >= 0 ? copy.spinning : copy.reels.replace("{p}", String(Math.round(alive * 100))));
          // On a phone the machine fills the width: the tag stands in front of the ring, left-aligned, clear of the reels.
          const phone = view.width < 500;
          const front = phone ? project(cam, view, 0, 0, 3.3) : p;
          const y = front.y - (phone ? 0 : 10);
          tag.place(phone ? 12 : p.x + 18, y, a * ss(0.3, 1, f.stages[1]) * clear(y + 10), view.width, view.width < 900);
        },
        hide: () => tag.hide(),
        dispose: () => tag.dispose(),
      };
    },
  };
  return era;
};
