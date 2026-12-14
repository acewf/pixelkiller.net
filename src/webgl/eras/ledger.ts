/**
 * 02 Ledger: the cold vault (spec #28, 4.5). Loaded by the director when its section is near.
 *
 * - Seep: violet light; a chain of blocks appears along one grid row, linked one by one as you scroll.
 * - Object: the device's outline draws round the plan, then the device lands as voxels: the model's (a generic slab of
 *   our own design, public/models/eras/ledger.glb: a square screen, one round button, side keys, a cable port; no
 *   swivel cover, no stick shape, no real device's proportions, no mark). A grid line becomes its cable to the chain.
 *   The plan is its screen: nine raised keys on dark glass in a bezel (the floor draws the glass, at one depth with
 *   the keys, so nothing of the model's cuts across them).
 * - Alive: the nine keys light in sequence; the key under the pointer lights.
 * - Toy: "Confirm on device": a ring fills over 900 ms (wall clock) on the device's button, then the keys spell a
 *   tick in mint, cap by cap (the rest dim), and a new block joins the chain.
 * - Voxels: nine key caps (the orange one orange), and the model cut into the body.
 */
import { site } from "@/content/site";
import { group, LEDGER_BLOCK } from "@/components/eras/toys/logic";
import { createTag } from "@/components/eras/props/tag";
import { bezier, dur, ease, staggerLine } from "@/motion/tokens";
import { ERAS } from "@/theme/eras";
import { clamp01, ss } from "./build";
import { project } from "./camera";
import type { EraFactory, EraFrame, EraModel, EraModule, EraPiece, Vox } from "./types";
import { createKit, planPieces, rgbs, toVox } from "./voxels";

/** The chunk's marker: the e2e suite checks this module is fetched only when its section is near. */
const MARKER = "pk-era-module:ledger";

const palette = ERAS.ledger;
const v3 = (c: readonly number[]) => `vec3(${c.map((x) => x.toFixed(4)).join(", ")})`;
const MINT: readonly number[] = [0.361, 0.949, 0.722];

/** The ring on the device fills over this long (wall-clock seconds), as the toy's own timer does. */
export const CONFIRM_SECONDS = 0.9;
/** The mint tick holds this long, then fades. */
const OK_SECONDS = 3.4;
/**
 * The caps that spell the tick (column, row of the keys), in the order they pop, `staggerLine` apart, each on
 * `ease.snap`. Seen from the era's camera (the keys a diamond, the orange key at its foot): the left corner, down one
 * to the foot of the tick, then up two to the right.
 */
export const CHECK: readonly (readonly [number, number])[] = [
  [0, 0],
  [0, 1],
  [1, 1],
  [2, 1],
];
/** Each check cap's pop (0..1, a little past 1 as it snaps) `t` seconds after the confirmation. */
export const tickPops = (t: number) => CHECK.map((_, i) => bezier(ease.snap, clamp01((t - (i * staggerLine) / 1000) / (dur[2] / 1000))));

/** Blocks the toy can add to the chain (the tag keeps counting). */
const MAX_BLOCKS = 3;

export interface Confirm {
  confirming: boolean;
  /** The ring, 0..1. */
  ring: number;
  /** The tick, 0..1. */
  ok: number;
  /** Seconds the tick has left. */
  hold: number;
  /** Confirmations so far. */
  blocks: number;
}

/** A press: the ring starts filling. */
export const startConfirm = (c: Confirm): Confirm => ({ ...c, confirming: true, ring: 0, ok: 0, hold: 0 });
/** The device confirmed (the toy's timer, or at once under reduced motion): a tick, and a block on the chain. */
export const confirmed = (c: Confirm): Confirm => ({ confirming: false, ring: 1, ok: 1, hold: OK_SECONDS, blocks: c.blocks + 1 });

/**
 * Steps the toy's visuals by `real`, the wall-clock seconds since the last frame (never the scene's clamped step), so
 * 900 ms is 900 ms on a slow frame. A still stage keeps the tick (the result shows at once and stays).
 */
export function stepConfirm(c: Confirm, real: number, still: boolean): Confirm {
  if (c.confirming) return { ...c, ring: Math.min(1, c.ring + real / CONFIRM_SECONDS) };
  if (c.hold > 0 && !still) {
    const hold = Math.max(0, c.hold - real);
    return hold > 0 ? { ...c, hold, ok: ss(0, 0.6, hold) } : { ...c, hold: 0, ok: 0, ring: 0 };
  }
  return c;
}

/** The chain's length: grown by scroll through the section, plus a block per confirmation. */
export const chainLength = (seep: number, progress: number, blocks: number) =>
  Math.min(10, seep * (1 + 6 * ss(0.02, 0.85, progress)) + Math.min(MAX_BLOCKS, blocks) * seep);

const HEAD = /* glsl */ `
uniform float uChain, uConfirm, uOk, uKeys;
uniform vec4 uTick;
const vec3 VIO = ${v3(palette.glow)}, MINT = ${v3(MINT)}, GLASS = vec3(0.051, 0.043, 0.09), BEZEL = vec3(0.227, 0.192, 0.376);
const vec2 DEV_C = vec2(0.0, 0.95), DEV_H = vec2(1.95, 3.05);
float ledgerBack(float x){ x = clamp(x, 0.0, 1.0); float y = x - 1.0; return 1.0 + 2.70158 * y * y * y + 1.70158 * y * y; }
float ledgerTick(vec2 c){ return dot(uTick, step(vec4(${CHECK.map(([x, y]) => `distance(c, vec2(${x}.0, ${y}.0))`).join(", ")}), vec4(0.1))); }
`;

/**
 * A chain of blocks along one grid row, linked one by one (the newest breathes), and the device's outline drawing
 * itself round the plan, where the slab will land.
 */
const SEEP = /* glsl */ `
    float fogL = exp(-vd * 0.028);
    col += (VIO * 0.11 + MINT * 0.05 * uOk) * seep * exp(-r2 / 55.0) * dark * deco * flr;
    float kx = clamp(floor((p.x + 3.0) / 2.0), 0.0, 9.0);
    vec2 bl = p - vec2(-2.0 + 2.0 * kx, -4.0);
    float pop = ledgerBack(clamp(uChain - kx, 0.0, 1.0)), shown = step(0.01, pop);
    float bd = sdBox(bl, vec2(0.42 * pop));
    float newest = step(abs(kx - floor(uChain - 0.001)), 0.1);
    vec3 bc = mix(VIO, MINT, newest * max(uOk, 0.35 + 0.35 * sin(uTime * 4.0)));
    vec2 bu = (bl / 0.42 * 0.5 + 0.5) * 3.0;
    float bit = step(0.45, hash(floor(bu) + kx * 7.3)) * aa(max(abs(fract(bu).x - 0.5), abs(fract(bu).y - 0.5)) - 0.3, px / 0.28) * step(max(abs(bl.x), abs(bl.y)), 0.4 * pop);
    float chainA = shown * seep * fogL * deco * flr;
    pkPaint(bc * 0.16, aa(bd, px) * 0.9 * chainA);
    pkPaint(bc, (aa(abs(bd) - px, px) + bit * 0.75) * chainA);
    float lk = aa(abs(p.y + 4.0) - px * 1.2, px) * step(-2.0, p.x) * step(p.x, -2.0 + 2.0 * (uChain - 1.0)) * step(0.42, abs(bl.x));
    pkPaint(mix(VIO, MINT, uOk), lk * max(0.0, 0.45 + 0.55 * sin(p.x * 6.0 - uTime * 5.0)) * seep * fogL * deco * flr);
    float angp = fract(atan(p.y - DEV_C.y, p.x - DEV_C.x) / TAU + 0.75);
    pkPaint(VIO, aa(abs(sdRound(p - DEV_C, DEV_H, 0.7)) - px, px) * step(angp, smoothstep(0.34, 0.6, uW)) * (1.0 - rest) * deco * flr);
`;

/**
 * The cable (a grid line from the device to the chain, a pulse running along it); the device's screen, the nine keys
 * as raised caps (the plan's pieces), lit in sequence and by the pointer, on dark glass in its bezel (the model's
 * screen part, drawn here so keys and glass share one depth), and the tick spelled in caps; round the model's button,
 * the confirm ring. (No comments in the GLSL: they would ship.)
 */
const OBJECT = /* glsl */ `
    float cb = aa(abs(p.x) - px * 1.4, px) * step(-4.0, p.y) * step(p.y, -2.05);
    float pulse = exp(-pow((fract(-p.y * 0.3 - uTime * 0.7) - 0.5) * 5.0, 2.0));
    col = mix(col, mix(VIO * 0.7, MINT, pulse * (0.35 + 0.65 * uOk)), cb * rest * deco * flr);
    if (rest > 0.0005) {
      vec2 kp = pkPlaneAt(rf, 0.4), kc = floor(kp + 1.5), kf = fract(kp + 1.5) - 0.5;
      vec2 sp = pkPlaneAt(rf, 0.35), sf = fract(sp + 1.5) - 0.5;
      float kAcc = step(kc.x, 0.5) * step(1.5, kc.y), dim = 1.0 - 0.7 * uOk;
      if (max(abs(kp.x), abs(kp.y)) < 1.5 && sdRound(kf, vec2(0.37), 0.09) < 0.0 && pkPresent(kp, uVin, uVout) > 0.5) {
        float order = mod((kc.x + kc.y * 3.0) * 4.0 + 2.0, 9.0), stp = mod(uTime * 1.7, 13.0);
        vec2 pk = floor(uPtr.xy + 1.5);
        float on = max(max(step(order + 0.5, stp) * step(stp, 10.5), step(abs(kc.x - pk.x), 0.1) * step(abs(kc.y - pk.y), 0.1) * uPtr.z), uKeys) * alive;
        vec3 kcol = mix(VIO, ACC, kAcc);
        vec3 c = kcol * (0.2 + 0.62 * max(on, kAcc * 0.8)) * dim;
        float edge = (1.0 - smoothstep(0.0, px * 2.0, abs(sdRound(kf, vec2(0.37), 0.09)) - px)) * 0.6, tk = ledgerTick(kc);
        c = mix(c, kcol * 1.2 * dim, edge);
        c = mix(c, MINT * (0.9 + 0.5 * max(tk - 1.0, 0.0) * 4.0 + 0.25 * edge), min(tk, 1.0) * uOk);
        col = mix(col, c, deco);
        zHit = dot(vec3(kp.x, 0.4, kp.y) - uCam, uF);
      } else if (max(abs(sp.x), abs(sp.y)) < 1.5 && sdRound(sf, vec2(0.37), 0.09) < 0.0 && pkPresent(sp, uVin, uVout) > 0.5) {
        vec2 sc = floor(sp + 1.5);
        vec3 c = mix(VIO, ACC, step(sc.x, 0.5) * step(1.5, sc.y)) * 0.22 * dim;
        col = mix(col, mix(c, MINT * 0.5, min(ledgerTick(sc), 1.0) * uOk), deco);
        zHit = dot(vec3(sp.x, 0.375, sp.y) - uCam, uF);
      } else {
        vec2 gp = pkPlaneAt(rf, 0.344), zp = pkPlaneAt(rf, 0.352);
        float bz = step(sdRound(zp, vec2(1.72), 0.16), 0.0) * step(0.0, sdRound(zp, vec2(1.6), 0.1)) * pkPresent(zp, uVin, uVout);
        float gs = (1.0 - bz) * step(sdRound(gp, vec2(1.6), 0.1), 0.0) * pkPresent(gp, uVin, uVout);
        if (bz > 0.5) {
          col = mix(col, BEZEL * (1.0 + 0.2 * smoothstep(1.6, 1.72, max(abs(zp.x), abs(zp.y)))), deco);
          zHit = dot(vec3(zp.x, 0.352, zp.y) - uCam, uF);
        } else if (gs > 0.5) {
          col = mix(col, GLASS + VIO * 0.03 * exp(-dot(gp - vec2(-0.6, -0.9), gp - vec2(-0.6, -0.9)) / 2.0), deco);
          zHit = dot(vec3(gp.x, 0.344, gp.y) - uCam, uF);
        }
      }
      vec2 bp = pkPlaneAt(rf, 0.436) - vec2(0.0, 2.75); float br = length(bp);
      float rg = aa(abs(br - 0.4) - 0.045, px) * pkPresent(vec2(0.0, 2.75), uVin, uVout);
      if (rg > 0.001) {
        col = mix(col, mix(VIO * 0.45, MINT, max(step(fract(atan(bp.x, -bp.y) / TAU), uConfirm) * step(0.001, uConfirm), uOk)), rg * deco);
        col += MINT * 0.4 * uOk * rg * (0.6 + 0.4 * sin(uTime * 6.0));
      }
    }
`;

/**
 * Its object as voxels: nine raised key caps (the plan's pieces, the orange one orange) on the model's screen, and the
 * model's case, screen, button, side keys and port cut into the body (216, or 54 below 900 px).
 */
export function ledgerVoxels(narrow: boolean, cut?: readonly EraPiece[][]): { inn: Vox[] } {
  const kit = createKit(narrow, 2026);
  const fly = rgbs(palette.flight);
  const keys = planPieces(kit, 0.74, 0.05, 0.375, () => [0.32, 0.27, 0.45], fly).map((v) => ({ ...v, part: "key" }));
  return { inn: [...keys, ...(cut ? toVox(cut[0], kit, fly) : [])] };
}

/** Its model: what the mesh pass draws, and what is cut into pieces (types.ts `EraModel`). */
/** The screen is cut (its pieces fly) but drawn by the floor, at one depth with the keys: the mesh's glass cut across them. */
export const MODEL: EraModel = { name: "ledger", draw: ["case", "button", "side keys", "port"], cut: [{ parts: ["case", "screen", "button", "side keys", "port"], count: [216, 54] }] };

export const createEra: EraFactory = () => {
  performance.mark(MARKER);
  const copy = site.work.eras.stage.ledger;
  let c: Confirm = { confirming: false, ring: 0, ok: 0, hold: 0, blocks: 0 };
  let chain = 1;
  /** A still frame has every key lit. */
  let keys = 0;
  let tick = [0, 0, 0, 0];

  const era: EraModule = {
    id: "ledger",
    pose: { yaw: -40, pitch: 41, zoom: 0.83, tz: 0.8, tx: 1.04, ty: -1.19 },
    poseMobile: { yaw: -40, pitch: 41, zoom: 0.88, tz: 0.8, tx: 0.29, ty: -0.74 },
    glsl: { head: HEAD, seep: SEEP, object: OBJECT, alive: "", accGlow: "1.0 - rest * 0.75" },
    uniforms: ["uChain", "uConfirm", "uOk", "uKeys", "uTick"],
    update(f: EraFrame) {
      c = stepConfirm(c, f.real, f.still);
      chain = chainLength(f.stages[0], f.progress, c.blocks);
      keys = f.still ? 1 : 0;
      // The tick spells itself cap by cap from the confirmation; a still frame shows it whole.
      tick = f.still ? [1, 1, 1, 1] : tickPops(OK_SECONDS - c.hold);
      // The keys run in sequence and the newest block breathes while the era is on stage.
      return f.w > 0.002 && !f.still && (f.quality > 0 || c.confirming || c.hold > 0);
    },
    upload(gl, at) {
      gl.uniform1f(at.uChain, chain);
      gl.uniform1f(at.uConfirm, c.ring);
      gl.uniform1f(at.uOk, c.ok);
      gl.uniform1f(at.uKeys, keys);
      gl.uniform4f(at.uTick, tick[0], tick[1], tick[2], tick[3]);
    },
    voxels: ledgerVoxels,
    model: MODEL,
    toy(action) {
      if (action === "confirm") c = startConfirm(c);
      else if (action === "confirmed") c = confirmed(c);
    },
    debug: () => ({ ...c, chain }),
    props(layer) {
      const tag = createTag(layer, palette.acc, { bright: palette.acc2 });
      return {
        place(cam, view, f, alpha, clear) {
          const p = project(cam, view, 0, 0.34, -2.1);
          const text =
            c.ok > 0.05
              ? copy.confirmed.replace("{block}", group(LEDGER_BLOCK + c.blocks))
              : c.confirming
                ? copy.hold.replace("{p}", String(Math.round(c.ring * 100)))
                : copy.chain.replace("{n}", String(Math.max(1, Math.round(chain))));
          tag.set(text);
          const y = p.y - 46;
          tag.place(p.x + 18, y, alpha * f.stages[2] * clear(y + 10), view.width, view.width < 900);
        },
        hide: () => tag.hide(),
        dispose: () => tag.dispose(),
      };
    },
  };
  return era;
};
