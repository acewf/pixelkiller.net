/**
 * 08 Pkage: club night, candy day (spec #28, 4.11, after the owner's own Pkage piece). Loaded by the director when its
 * section is near.
 *
 * - Seep: magenta and lime light breathing on the beat (124 BPM), and halftone dots riding the grid round the plan.
 * - Object: the model's pyramid of artist cubes (public/models/eras/pkage.glb): nine on the plan's squares, standing on
 *   nine pads the floor draws, four on them, one on top; each cube's front a blank name plate, its back a portrait of
 *   our own. A music player stands at the front right.
 * - Alive: the pads light four on the floor; a ring of equaliser bars round the plan follows a synthetic spectrum,
 *   scroll speed raising its energy. As you scroll through the section the cubes turn, one after another, to show
 *   their artists, and turn back before the next era: a cube turns only while no hand-over touching the era is in
 *   flight, so at every let-go and landing it faces front and the floor pass and the cubes agree.
 * - Pointer: the base cube over it turns to its artist; its pad lights.
 * - Toy: "Play": the player runs (its strip fills over a 48 s loop), the beat drops (every pad flashes once) and
 *   restarts from the press, the equaliser runs at full energy, and the cubes turn to their artists one after another,
 *   a sixteenth apart; "Pause" turns them back. With sound on (src/audio), the player plays a 124 BPM groove from the
 *   press, in time with the pads, and ticks as each cube turns.
 * - Photosensitivity (WCAG 2.3.1): a pad flashes at most once a beat (2.07 a second); a drop flashes every pad once and
 *   holds the beat for two beats after it, and another drop waits a second and more, so no pad flashes more than three
 *   times in any second (`padLevels`, pkage.test.ts). The pads and the ring are small against the viewport, and none of
 *   it is red. Reduced motion: one still (pads in a pattern, the equaliser mid, alternate cubes turned), no beat; Play
 *   shows its result at once (every cube turned to its artist), with no turn.
 * - Voxels: the nine pads (the orange one is the drop), and with the model in, the fourteen cubes, each a single piece
 *   that leaves and lands as itself (gated as a whole: the base cubes at their own cell, the upper ones at the last of
 *   the cells they stand over), and the player cut from the model into the rest of the pool's body: one cube a piece,
 *   so each artist cube lands as one cube growing into it, in one beat, not as a crowd merging.
 */
import { site } from "@/content/site";
import { createTag } from "@/components/eras/props/tag";
import { LOOP_SECONDS } from "@/components/eras/toys/logic";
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
/** After a drop the beat holds this long. */
export const DROP_REST = 2 * PERIOD;
/** A drop comes at most this often (seconds). */
export const DROP_COOL = 1.2;
/** The pads' resting light, and the orange pad (the drop: its own colour, never flashed). */
const PAD_REST = 0.12;
export const ORANGE_PAD = 6;
/** Play turns the cubes one after another, a sixteenth of a beat apart (the sound ticks on the same steps). */
export const TURN_STEP = PERIOD / 4;
/** The pads a beat walks round, the kick (the centre pad) on every beat. */
const RING = [0, 1, 2, 5, 8, 7, 3];

/**
 * Each pad's light at time `t` on the beat's clock, `drop` seconds after the last drop (Infinity for none), at `gain`
 * (1 playing, less paused): the kick lights the centre pad on every beat and a pad walking the ring with it, each
 * decaying within the beat; a drop lights every pad once and holds the beat for `DROP_REST`.
 */
export function padLevels(t: number, drop: number, gain: number, out = new Float32Array(9)): Float32Array {
  out.fill(PAD_REST);
  out[ORANGE_PAD] = 0;
  if (drop < DROP_REST) {
    const e = Math.exp(-drop * 5);
    for (let i = 0; i < 9; i++) if (i !== ORANGE_PAD) out[i] = Math.max(PAD_REST, e);
    return out;
  }
  const b = t / PERIOD;
  const k = Math.floor(b);
  const e = Math.exp(-(b - k) * 6) * gain;
  out[4] = Math.max(out[4], e);
  const r = RING[((k % RING.length) + RING.length) % RING.length];
  out[r] = Math.max(out[r], e * 0.9);
  return out;
}

/** The ring's sixteen bars at time `t` on the beat's clock and `energy` (0..1), `drop` s after the last drop: 0..1 each. */
export function eqLevels(t: number, energy: number, drop: number, out = new Float32Array(16)): Float32Array {
  const b = t / PERIOD;
  const kick = Math.exp(-(b - Math.floor(b)) * 5);
  for (let k = 0; k < 16; k++) {
    const v = 0.5 + 0.5 * Math.sin(t * (1.3 + 0.21 * k) + k * 2.1) * Math.cos(t * 0.7 + k * 0.9);
    const band = k % 8;
    const low = band < 3 ? 1 - band * 0.25 : 0.2;
    out[k] = clamp01(0.15 + energy * (0.45 * v + 0.4 * kick * low));
    if (drop < 1.5) out[k] = Math.max(out[k], Math.exp(-drop * 2.5));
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
/** Their body colours, as the model paints them. */
const BODIES = ["#ff2ea6", "#a1086e", "#c6ff00", "#ff7cc6", "#ff2ea6", "#fff4fb", "#ff5b37", "#a1086e", "#ff7cc6", "#c6ff00", "#ff2ea6", "#a1086e", "#ff7cc6", "#fff4fb"] as const;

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

const names = CUBES.map((_, i) => `artist ${String(i + 1).padStart(2, "0")}`);
/** The model's parts the mesh pass draws, in this order: the fourteen cubes, the player, its progress strip. */
const DRAW = [...names, "player", "progress"] as const;
/** The player's place and the way its face looks (the model turns it by -24 degrees). */
const PLAYER: readonly [number, number] = [2, 1];
const FACE = (-24 * Math.PI) / 180;

/**
 * Its model: what the mesh pass draws, what is cut into pieces, and the cubes gated as wholes (types.ts `EraModel`).
 * The player is cut into the rest of the pool's body, so the body is exactly the pool's: every cube flies to one piece,
 * and each artist cube lands as the one cube that grows into it (and leaves as one), never as many merging.
 */
export const MODEL: EraModel = {
  name: "pkage",
  draw: DRAW,
  cut: [{ parts: ["player"], count: [POOL.wide.body - CUBES.length, POOL.narrow.body - CUBES.length] }],
  gates: Object.fromEntries(CUBES.map((c, i) => [names[i], cubeGate(c)])),
};

/**
 * Its object as voxels: the nine pads (the plan's pieces), and with the model cut, the fourteen cubes, each one piece
 * gated as a whole, and the player's pieces.
 */
export function pkageVoxels(narrow: boolean, cut?: readonly EraPiece[][]): { inn: Vox[] } {
  const kit = createKit(narrow, 2009);
  const fly = rgbs(palette.flight);
  const pads = planPieces(kit, 0.92, PAD_TOP, PAD_TOP / 2, () => PAD, fly).map((v) => ({ ...v, part: "pad" }));
  if (!cut) return { inn: pads };
  const cubes = CUBES.map((p, i): Vox => ({ p: [...p] as V3, s: [CUBE, CUBE, CUBE], c: hexToRgb(BODIES[i]), f: kit.pick(fly), part: names[i], k: "box", at: cubeGate(p) }));
  return { inn: [...pads, ...cubes, ...toVox(cut[0], kit, fly)] };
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
 * and magenta at the tip; none where the player stands. (No comments in the GLSL: they would ship.)
 */
const ALIVE = /* glsl */ `
    float ea = atan(p.y, p.x), eb = ea / TAU * 16.0 + 8.0, ek = floor(eb), ef = fract(eb);
    float lvl = uEq[int(clamp(ek, 0.0, 15.0))];
    float er = r - 2.2, ed = 1.2 * lvl * alive;
    float seg = step(fract(er * 9.0), 0.62) * step(0.0, er) * step(er, ed) * step(0.2, ef) * step(ef, 0.8);
    float clear = step(0.35, abs(ea - 0.4636));
    vec3 ec = mix(LIME, MAG, clamp(er / 1.2, 0.0, 1.0));
    col = mix(col, ec * 0.85, seg * clear * deco * (1.0 - 0.85 * textSide) * (1.0 - under) * flr * 0.85);
    col += ec * 0.08 * exp(-pow(er - ed * 0.5, 2.0) / 0.4) * clear * alive * dark * deco * flr * (1.0 - under);
`;

/* ------------------------------------------------------------------ the module */

/** A column-major turn about the vertical through (x, z), lifted by `y`. */
function turnAbout(out: Float32Array, o: number, a: number, x: number, z: number, y: number) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  out.set([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, x - (c * x + s * z), y, z - (-s * x + c * z), 1], o);
}

/** A column-major stretch by `k` along the floor direction `u` (unit, y 0) about the point (px, pz). */
function stretchAlong(out: Float32Array, o: number, k: number, u: readonly [number, number], px: number, pz: number) {
  const [ux, uz] = u;
  const m = [1 + (k - 1) * ux * ux, (k - 1) * ux * uz, (k - 1) * uz * ux, 1 + (k - 1) * uz * uz];
  out.set([m[0], 0, m[2], 0, 0, 1, 0, 0, m[1], 0, m[3], 0, px - (m[0] * px + m[1] * pz), 0, pz - (m[2] * px + m[3] * pz), 1], o);
}

/** The still frame: alternate cubes turned, the pads in a pattern, the equaliser mid. */
const STILL_TURN = CUBES.map((_, i) => (i % 3 === 1 ? 1 : 0));
const STILL_PADS = Float32Array.from([0.9, 0.12, 0.9, 0.12, 0.9, 0.12, 0, 0.12, 0.9]);
const STILL_EQ = Float32Array.from({ length: 16 }, (_, k) => 0.35 + 0.25 * Math.abs(Math.sin(k * 1.7)));

export const createEra: EraFactory = () => {
  performance.mark(MARKER);
  const copy = site.work.eras.stage.pkage;
  // The toy may have been pressed before this module arrived: start from the button's state.
  let playing = document.getElementById("toy-pkage")?.dataset.state === "playing";
  let since = playing ? 9 : 0;
  let drop = Infinity;
  let loop = 0;
  // The beat's clock: wall-clock seconds since the last drop, so after a press the kick falls where the sound's does.
  // It restarts only at a drop, while every pad is lit and the beat held, so restarting it never adds a flash.
  let clock = 0;
  let still = false;
  let speed = 0;
  let lastY = window.scrollY;
  let free = 0;
  const turn = new Float32Array(CUBES.length);
  let pads = new Float32Array(9);
  let eq = new Float32Array(16);
  const pose = new Float32Array(DRAW.length * 16);
  const u: [number, number] = [Math.cos(FACE), -Math.sin(FACE)];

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
      drop += f.real;
      since += f.real;
      clock += f.real;
      if (playing && !still) loop = (loop + f.real) % LOOP_SECONDS;
      // The cubes turn only while no hand-over touching the era is in flight (they run below a build of 0.72).
      free = still ? 1 : ss(0.86, 0.98, f.w);
      const hover = f.pointer[2] > 0.5 ? Math.floor(f.pointer[1] + 1.5) * 3 + Math.floor(f.pointer[0] + 1.5) : -1;
      const inPlan = Math.max(Math.abs(f.pointer[0]), Math.abs(f.pointer[1])) < 1.5;
      let moving = false;
      CUBES.forEach((_, i) => {
        // Reduced motion: no turn, the result at once (Play shows every artist, Pause the still's alternate cubes).
        if (still) {
          turn[i] = playing ? 1 : STILL_TURN[i];
          return;
        }
        const played = playing ? clamp01((since - TURN_STEP * i) / 0.01) : 0;
        const target = Math.max(scrollTurn(f.progress, i), played, i < 9 && inPlan && i === hover ? 1 : 0);
        const step = f.real / PERIOD;
        const next = turn[i] + Math.sign(target - turn[i]) * Math.min(Math.abs(target - turn[i]), step);
        if (next !== turn[i]) moving = true;
        turn[i] = next;
      });
      if (still) {
        pads = STILL_PADS.slice();
        eq = STILL_EQ.slice();
      } else {
        padLevels(clock, drop, playing ? 1 : 0.55, pads);
        if (hover >= 0 && inPlan && hover !== ORANGE_PAD) pads[hover] = Math.max(pads[hover], 0.7 * f.pointer[2]);
        eqLevels(clock, playing ? 1 : 0.3 + 0.5 * Math.min(1, speed / 1800), drop, eq);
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
      pose.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], CUBES.length * 16);
      // The strip fills over the loop, from its left end (the player's centre, as the model builds it).
      stretchAlong(pose, (CUBES.length + 1) * 16, still ? 0.4 : Math.max(0.02, loop / LOOP_SECONDS), u, PLAYER[0], PLAYER[1]);
      return pose;
    },
    toy(action) {
      const next = action === "play";
      if (next === playing) return;
      playing = next;
      since = 0;
      if (playing && drop >= DROP_COOL) drop = clock = 0;
    },
    debug: () => ({
      playing,
      pads: [...pads].map((x) => +x.toFixed(3)),
      turn: [...turn].map((x) => +x.toFixed(3)),
      // How far each cube is turned as drawn (0 front, 1 its artist): 0 whenever a hand-over touching the era flies.
      shown: [...turn].map((x) => +(ss(0, 1, x) * free).toFixed(3)),
      loop: +loop.toFixed(2),
      drop: Number.isFinite(drop) ? +drop.toFixed(2) : -1,
    }),
    props(layer) {
      const tag = createTag(layer, palette.acc, { bright: palette.acc2 });
      return {
        place(cam, view, f, alpha) {
          const p = project(cam, view, 1.1, 0, 2.2);
          const shown = turn.reduce((n, t, i) => (t > 0.5 ? i + 1 : n), 0);
          tag.set(playing && shown ? copy.playing.replace("{n}", String(shown).padStart(2, "0")) : copy.deck);
          tag.place(p.x + 14, p.y + 6, alpha * f.stages[2] * (f.narrow ? 0 : 1), view.width, false);
        },
        hide: () => tag.hide(),
        dispose: () => tag.dispose(),
      };
    },
  };
  return era;
};
