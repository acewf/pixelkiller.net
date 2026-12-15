/**
 * 08 Pkage: club night, candy day (spec #28, 4.11, after the owner's own Pkage piece). Loaded by the director when its
 * section is near.
 *
 * - Seep: magenta and lime light breathing on the beat (124 BPM), and halftone dots riding the grid round the plan.
 * - Object: the model's pyramid of artist cubes (public/models/eras/pkage.glb): nine on the plan's squares, standing on
 *   nine pads the floor draws, four on them, one on top; each cube's front a blank name plate, its back a portrait of
 *   our own.
 * - Alive: the pads light four on the floor; a ring of equaliser bars round the plan follows a synthetic spectrum,
 *   scroll speed raising its energy. As you scroll through the section the cubes turn, one after another, to show
 *   their artists, and turn back before the next era: a cube turns only while no hand-over touching the era is in
 *   flight, so at every let-go and landing it faces front and the floor pass and the cubes agree.
 * - Pointer: the base cube over it turns to its artist; its pad lights.
 * - Photosensitivity (WCAG 2.3.1): a pad flashes at most once a beat (2.07 a second), so no pad flashes more than three
 *   times in any second (`padLevels`, pkage.test.ts). The pads and the ring are small against the viewport, and none of
 *   it is red. Reduced motion: one still (pads in a pattern, the equaliser mid, alternate cubes turned), no beat.
 * - Voxels: the nine pads (the orange one on the plan's orange cell), and with the model in, the fourteen cubes cut
 *   into the whole of the pool's body, each cube's pieces gated as one (the base cubes at their own cell, the upper
 *   ones at the last of the cells they stand over): one cube a piece, so each artist cube is built by its own pieces
 *   landing together, in one beat, and leaves the same way, never as a crowd merging.
 */
import { site } from "@/content/site";
import { createTag } from "@/components/eras/props/tag";
import { beat } from "@/motion/tokens";
import { ERAS, hexToRgb, type Rgb } from "@/theme/eras";
import { cellDelay, clamp01, ss } from "./build";
import { project } from "./camera";
import type { EraFactory, EraFrame, EraModel, EraModule, EraPiece, V3, Vox } from "./types";
import { createKit, planPieces, POOL, rgbs, toVox } from "./voxels";

/** The chunk's marker: the e2e suite checks this module is fetched only when its section is near. */
const MARKER = "pk-era-module:pkage";

const palette = ERAS.pkage;

/* ------------------------------------------------------------------ the beat */

/** One beat, in seconds (124 BPM). */
export const PERIOD = beat / 1000;
/** The pads' resting light, the beat's peak on them, and the orange pad (the plan's orange cell, never flashed). */
const PAD_REST = 0.12;
const PAD_PEAK = 0.55;
export const ORANGE_PAD = 6;
/** The pads a beat walks round, the kick (the centre pad) on every beat. */
const RING = [0, 1, 2, 5, 8, 7, 3];

/**
 * Each pad's light at time `t` on the beat's clock: the kick lights the centre pad on every beat and a pad walking the
 * ring with it, each decaying within the beat.
 */
export function padLevels(t: number, out = new Float32Array(9)): Float32Array {
  out.fill(PAD_REST);
  out[ORANGE_PAD] = 0;
  const b = t / PERIOD;
  const k = Math.floor(b);
  const e = Math.exp(-(b - k) * 6) * PAD_PEAK;
  out[4] = Math.max(out[4], e);
  const r = RING[((k % RING.length) + RING.length) % RING.length];
  out[r] = Math.max(out[r], e * 0.9);
  return out;
}

/** The ring's sixteen bars at time `t` on the beat's clock and `energy` (0..1): 0..1 each. */
export function eqLevels(t: number, energy: number, out = new Float32Array(16)): Float32Array {
  const b = t / PERIOD;
  const kick = Math.exp(-(b - Math.floor(b)) * 5);
  for (let k = 0; k < 16; k++) {
    const v = 0.5 + 0.5 * Math.sin(t * (1.3 + 0.21 * k) + k * 2.1) * Math.cos(t * 0.7 + k * 0.9);
    const band = k % 8;
    const low = band < 3 ? 1 - band * 0.25 : 0.2;
    out[k] = clamp01(0.15 + energy * (0.45 * v + 0.4 * kick * low));
  }
  return out;
}

/* ------------------------------------------------------------------ the pyramid */

/** The pads' top, and the cubes (as the model builds them: scripts/models/freecad/era_pkage.py). */
const PAD_TOP = 0.06;
const CUBE = 0.78;
/** Each cube's centre: base row by row from the back left, then the four, then the top. */
export const CUBES: readonly V3[] = [
  ...[-1, 0, 1].flatMap((z) => [-1, 0, 1].map((x): V3 => [x, PAD_TOP + CUBE / 2, z])),
  ...[-0.5, 0.5].flatMap((z) => [-0.5, 0.5].map((x): V3 => [x, PAD_TOP + 1.5 * CUBE, z])),
  [0, PAD_TOP + 2.5 * CUBE, 0],
];

/**
 * Where a cube is gated as a whole: a base cube at its own cell; an upper cube at the cell under it that lets go last
 * and lands last (farthest from the orange cell), so it is never set down before what it stands on.
 */
export function cubeGate(c: V3): readonly [number, number] {
  const h = CUBE / 2 - 0.01;
  let best: [number, number] = [Math.round(c[0]), Math.round(c[2])];
  for (const dx of [-h, h])
    for (const dz of [-h, h]) {
      const cell: [number, number] = [Math.floor(c[0] + dx + 0.5), Math.floor(c[2] + dz + 0.5)];
      if (cellDelay(...cell) > cellDelay(...best)) best = cell;
    }
  return best;
}

/** The model's parts, the fourteen cubes: the mesh pass draws them in this order, and they are cut into the body. */
const DRAW = CUBES.map((_, i) => `artist ${String(i + 1).padStart(2, "0")}`);

/**
 * Its model: what the mesh pass draws, what is cut into pieces, and the cubes gated as wholes (types.ts `EraModel`).
 * The cubes are cut into the whole of the pool's body, so every cube of the pool flies to one piece, none merging or
 * splitting, and each cube's pieces carry its gate: an artist cube lands (and leaves) whole, in one beat.
 */
export const MODEL: EraModel = {
  name: "pkage",
  draw: DRAW,
  cut: [{ parts: DRAW, count: [POOL.wide.body, POOL.narrow.body] }],
  gates: Object.fromEntries(CUBES.map((c, i) => [DRAW[i], cubeGate(c)])),
};

/** Its object as voxels: the nine pads (the plan's pieces), and with the model cut, the fourteen cubes' pieces. */
export function pkageVoxels(narrow: boolean, cut?: readonly EraPiece[][]): { inn: Vox[] } {
  const kit = createKit(narrow, 2009);
  const fly = rgbs(palette.flight);
  const pads = planPieces(kit, 0.92, PAD_TOP, PAD_TOP / 2, () => PAD, fly).map((v) => ({ ...v, part: "pad" }));
  return { inn: cut ? [...pads, ...toVox(cut[0], kit, fly)] : pads };
}

const PAD: Rgb = [0.17, 0.04, 0.12];

/** How far each cube is turned by scroll through the section (0 front, 1 its artist): one after another, then back. */
export const scrollTurn = (progress: number, i: number) => ss(0.12 + 0.035 * i, 0.2 + 0.035 * i, progress) * (1 - ss(0.74 + 0.008 * i, 0.84 + 0.008 * i, progress));

/* ------------------------------------------------------------------ GLSL */

const v3 = (c: readonly number[]) => `vec3(${c.map((x) => x.toFixed(4)).join(", ")})`;

const HEAD = /* glsl */ `
uniform float uPad[9];
uniform float uEq[16];
uniform float uBeat;
const vec3 MAG = ${v3(hexToRgb(palette.acc))}, LIME = ${v3(hexToRgb(palette.acc2))}, PADC = ${v3(PAD)};
`;

/**
 * Magenta and lime light round the plan, breathing on the beat (a few percent: never a flash), and halftone dots on the
 * floor round the plan, larger toward it; where they would fall closer than about four pixels apart they blend into
 * their mean tone, so they never beat into moiré toward the horizon. (No comments in the GLSL: they would ship.)
 */
const SEEP = /* glsl */ `
    float pd = deco * (1.0 - 0.85 * textSide) * (1.0 - under) * flr * exp(-vd * 0.03);
    float reach = smoothstep(0.0, 0.6, seep * 15.0 - r);
    col += mix(MAG, LIME, 0.5 + 0.5 * sin(r * 0.7 - uTime * 0.5)) * (0.05 + 0.015 * uBeat) * seep * exp(-r2 / 40.0) * dark * deco * flr;
    vec2 hd = fract(p * 4.0) - 0.5;
    float hr = (0.08 + 0.22 * smoothstep(6.0, 1.8, r)) * (0.5 + 0.5 * seep), hk = smoothstep(0.15, 0.35, px * 4.0);
    float hdot = mix(aa(length(hd) - hr, px * 4.0), min(PI * hr * hr, 1.0), hk);
    pkPaint(mix(mix(MAG, LIME, step(0.5, fract(dot(floor(p * 4.0), vec2(0.5))))), mix(MAG, LIME, 0.5), hk) * 0.5, hdot * 0.32 * smoothstep(1.55, 1.75, box) * reach * pd);
`;

/**
 * The nine pads under the cubes: dark, their rims lit by the beat (magenta and lime by turns; the orange pad orange),
 * and their light spilling onto the floor round them. (No comments in the GLSL: they would ship.)
 */
const OBJECT = /* glsl */ `
    float live = step(0.0005, rest);
    vec2 tp = pkPlaneAt(rf, ${PAD_TOP}), tc = floor(tp + 1.5), tl = fract(tp + 1.5) - 0.5;
    float onTop = step(max(abs(tp.x), abs(tp.y)), 1.5) * step(max(abs(tl.x), abs(tl.y)), 0.46) * pkPresent(tp, uVin, uVout) * live;
    float onSide = (1.0 - onTop) * inPlan * step(max(abs(f.x - 0.5), abs(f.y - 0.5)), 0.46) * pkPresent(p, uVin, uVout) * live;
    if (onTop > 0.5) {
      float lv = uPad[int(tc.y) * 3 + int(tc.x)], e = max(abs(tl.x), abs(tl.y)), acc = step(tc.x, 0.5) * step(1.5, tc.y);
      vec3 lc = mod(tc.x + tc.y, 2.0) < 0.5 ? MAG : LIME;
      vec3 c = mix(PADC, PADC * 0.6 + lc * (0.15 + 0.85 * lv), smoothstep(0.37, 0.41, e) * (1.0 - smoothstep(0.445, 0.46, e)));
      c = mix(c, mix(ACC * 0.7, ACC, smoothstep(0.37, 0.41, e)), acc);
      col = mix(col, c, deco);
      zHit = dot(vec3(tp.x, ${PAD_TOP}, tp.y) - uCam, uF);
    } else if (onSide > 0.5) {
      vec2 tw = abs(f - 0.5);
      col = mix(col, mix(PADC, ACC * 0.6, isAcc) * (tw.x > tw.y ? 1.1 : 0.75), deco);
    } else if (inPlan > 0.5) {
      vec2 dl = f - 0.5;
      col += (mod(ci.x + ci.y, 2.0) < 0.5 ? MAG : LIME) * uPad[int(ci.y) * 3 + int(ci.x)] * 0.22 * exp(-dot(dl, dl) / 0.14) * dark * deco * (1.0 - isAcc) * live;
    }
`;

/**
 * The equaliser: sixteen bars of light segments radiating round the plan, each as long as its level, lime at the foot
 * and magenta at the tip. (No comments in the GLSL: they would ship.)
 */
const ALIVE = /* glsl */ `
    float ea = atan(p.y, p.x), eb = ea / TAU * 16.0 + 8.0, ek = floor(eb), ef = fract(eb);
    float lvl = uEq[int(clamp(ek, 0.0, 15.0))];
    float er = r - 2.2, ed = 1.2 * lvl * alive;
    float seg = step(fract(er * 9.0), 0.62) * step(0.0, er) * step(er, ed) * step(0.2, ef) * step(ef, 0.8);
    vec3 ec = mix(LIME, MAG, clamp(er / 1.2, 0.0, 1.0));
    col = mix(col, ec * 0.85, seg * deco * (1.0 - 0.85 * textSide) * (1.0 - under) * flr * 0.85);
    col += ec * 0.08 * exp(-pow(er - ed * 0.5, 2.0) / 0.4) * alive * dark * deco * flr * (1.0 - under);
`;

/* ------------------------------------------------------------------ the module */

/** A column-major turn about the vertical through (x, z), lifted by `y`. */
function turnAbout(out: Float32Array, o: number, a: number, x: number, z: number, y: number) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  out.set([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, x - (c * x + s * z), y, z - (-s * x + c * z), 1], o);
}

/** The still frame: alternate cubes turned, the pads in a pattern, the equaliser mid. */
const STILL_TURN = CUBES.map((_, i) => (i % 3 === 1 ? 1 : 0));
const STILL_PADS = Float32Array.from([0.9, 0.12, 0.9, 0.12, 0.9, 0.12, 0, 0.12, 0.9]);
const STILL_EQ = Float32Array.from({ length: 16 }, (_, k) => 0.35 + 0.25 * Math.abs(Math.sin(k * 1.7)));

export const createEra: EraFactory = () => {
  performance.mark(MARKER);
  const copy = site.work.eras.stage.pkage;
  // The beat's clock: wall-clock seconds since the module arrived.
  let clock = 0;
  let still = false;
  let speed = 0;
  let lastY = window.scrollY;
  let free = 0;
  const turn = new Float32Array(CUBES.length);
  let pads = new Float32Array(9);
  let eq = new Float32Array(16);
  const pose = new Float32Array(DRAW.length * 16);

  const era: EraModule = {
    id: "pkage",
    pose: { yaw: -24, pitch: 30, zoom: 1.22, tz: -0.2, tx: 1.09, ty: 0.59 },
    poseMobile: { yaw: -24, pitch: 32, zoom: 1.09, tz: -0.2, tx: 0.67, ty: 0.65 },
    glsl: { head: HEAD, seep: SEEP, object: OBJECT, alive: ALIVE, take: "step(box, 1.5) * pkPresent(p, uVin, uVout)", accGlow: "1.0 - rest * 0.7" },
    uniforms: ["uPad", "uEq", "uBeat"],
    update(f: EraFrame) {
      still = f.still;
      const y = window.scrollY;
      const v = f.dt > 0 ? (y - lastY) / f.dt : 0;
      lastY = y;
      speed = Math.abs(v) > 12000 ? 0 : speed + (Math.abs(v) - speed) * 0.2;
      if (speed < 4) speed = 0;
      clock += f.real;
      // The cubes turn only while no hand-over touching the era is in flight (they run below a build of 0.72).
      free = still ? 1 : ss(0.86, 0.98, f.w);
      const hover = f.pointer[2] > 0.5 ? Math.floor(f.pointer[1] + 1.5) * 3 + Math.floor(f.pointer[0] + 1.5) : -1;
      const inPlan = Math.max(Math.abs(f.pointer[0]), Math.abs(f.pointer[1])) < 1.5;
      let moving = false;
      CUBES.forEach((_, i) => {
        // Reduced motion: no turn, the still's alternate cubes.
        if (still) {
          turn[i] = STILL_TURN[i];
          return;
        }
        const target = Math.max(scrollTurn(f.progress, i), i < 9 && inPlan && i === hover ? 1 : 0);
        const step = f.real / PERIOD;
        const next = turn[i] + Math.sign(target - turn[i]) * Math.min(Math.abs(target - turn[i]), step);
        if (next !== turn[i]) moving = true;
        turn[i] = next;
      });
      if (still) {
        pads = STILL_PADS.slice();
        eq = STILL_EQ.slice();
      } else {
        padLevels(clock, pads);
        if (hover >= 0 && inPlan && hover !== ORANGE_PAD) pads[hover] = Math.max(pads[hover], 0.7 * f.pointer[2]);
        eqLevels(clock, 0.3 + 0.5 * Math.min(1, speed / 1800), eq);
      }
      return (f.w > 0.002 && !still && f.quality > 0) || moving || speed > 0;
    },
    upload(gl, at) {
      gl.uniform1fv(at.uPad, pads);
      gl.uniform1fv(at.uEq, eq);
      gl.uniform1f(at.uBeat, still ? 0 : Math.exp(-((clock / PERIOD) % 1) * 5));
    },
    voxels: pkageVoxels,
    model: MODEL,
    meshPose() {
      CUBES.forEach((c, i) => {
        const t = ss(0, 1, turn[i]) * free;
        turnAbout(pose, i * 16, Math.PI * t, c[0], c[2], 0.08 * Math.sin(Math.PI * t));
      });
      return pose;
    },
    debug: () => ({
      pads: [...pads].map((x) => +x.toFixed(3)),
      turn: [...turn].map((x) => +x.toFixed(3)),
      // How far each cube is turned as drawn (0 front, 1 its artist): 0 whenever a hand-over touching the era flies.
      shown: [...turn].map((x) => +(ss(0, 1, x) * free).toFixed(3)),
    }),
    props(layer) {
      const tag = createTag(layer, palette.acc, { bright: palette.acc2 });
      return {
        place(cam, view, f, alpha) {
          const p = project(cam, view, 1.1, 0, 2.2);
          tag.set(copy.deck);
          tag.place(p.x + 14, p.y + 6, alpha * f.stages[2] * (f.narrow ? 0 : 1), view.width, false);
        },
        hide: () => tag.hide(),
        dispose: () => tag.dispose(),
      };
    },
  };
  return era;
};
