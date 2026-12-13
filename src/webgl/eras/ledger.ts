/**
 * 02 Ledger: the cold vault (spec #28, 4.5). Loaded by the director when its section is near.
 *
 * - Seep: violet light; a chain of blocks appears along one grid row, linked one by one as you scroll.
 * - Object: the device's outline draws round the plan, then the slab lands as voxels; a grid line becomes its cable
 *   to the chain. The plan is its screen: nine keys. A generic slab of our own design (a square 3x3 matrix screen,
 *   one round button, a cable port): no swivel cover, no stick shape, no real device's proportions, no mark.
 * - Alive: the nine keys light in sequence; the key under the pointer lights.
 * - Toy: "Confirm on device": a ring fills over 900 ms (wall clock) on the device's button, then a mint tick, and a
 *   new block joins the chain.
 * - Voxels: nine key caps (the orange one orange) on a slab cut into pieces about 0.33 across; spares park inside it.
 */
import { site } from "@/content/site";
import { group, LEDGER_BLOCK } from "@/components/eras/toys/logic";
import { createTag } from "@/components/eras/props/tag";
import { ERAS } from "@/theme/eras";
import { ss } from "./build";
import { project } from "./camera";
import type { EraFactory, EraFrame, EraModule, Vox } from "./types";
import { createKit, planPieces, rgbs } from "./voxels";

/** The chunk's marker: the e2e suite checks this module is fetched only when its section is near. */
const MARKER = "pk-era-module:ledger";

const palette = ERAS.ledger;
const v3 = (c: readonly number[]) => `vec3(${c.map((x) => x.toFixed(4)).join(", ")})`;
const MINT: readonly number[] = [0.361, 0.949, 0.722];

/** The ring on the device fills over this long (wall-clock seconds), as the toy's own timer does. */
export const CONFIRM_SECONDS = 0.9;
/** The mint tick holds this long, then fades. */
const OK_SECONDS = 3.4;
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
const vec3 VIO = ${v3(palette.glow)}, MINT = ${v3(MINT)};
const vec2 DEV_C = vec2(0.0, 0.95), DEV_H = vec2(1.95, 3.05);
float ledgerBack(float x){ x = clamp(x, 0.0, 1.0); float y = x - 1.0; return 1.0 + 2.70158 * y * y * y + 1.70158 * y * y; }
float ledgerH(vec2 p, float h){ return sdRound(p - DEV_C, DEV_H, 0.7) < 0.0 && pkPresent(p, uVin, uVout) > 0.5 ? h : 0.0; }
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
 * The cable (a grid line from the device to the chain, a pulse running along it), and the device: a bevelled slab,
 * the screen with its nine keys, the button and its ring, the cable port. (No comments in the GLSL: they would ship.)
 */
const OBJECT = /* glsl */ `
    float cb = aa(abs(p.x) - px * 1.4, px) * step(-4.0, p.y) * step(p.y, -2.05);
    float pulse = exp(-pow((fract(-p.y * 0.3 - uTime * 0.7) - 0.5) * 5.0, 2.0));
    col = mix(col, mix(VIO * 0.7, MINT, pulse * (0.35 + 0.65 * uOk)), cb * rest * deco * flr);
    float hD = 0.34 * step(0.0005, rest);
    if (hD > 0.002) {
      vec2 pt = pkPlaneAt(rf, hD);
      if (sdRound(pt - DEV_C, DEV_H, 0.7) < 0.5 || sdRound(p - DEV_C, DEV_H, 0.7) < 0.1) {
        float hy = -1.0, yPrev = hD; vec2 hp = p;
        for (int i = 0; i < 7; i++) {
          float y = hD * (1.0 - float(i) / 6.0); vec2 pp = pkPlaneAt(rf, y);
          float h = ledgerH(pp, hD);
          if (h >= y - 1e-4) {
            float a = yPrev, b = y; hp = pp;
            if (i > 0 && h > 0.0) for (int k = 0; k < 5; k++) { float mid = 0.5 * (a + b); vec2 pm = pkPlaneAt(rf, mid); if (ledgerH(pm, hD) >= mid - 1e-4) { b = mid; hp = pm; } else a = mid; }
            hy = h > 0.0 ? b : 0.0;
            break;
          }
          yPrev = y;
        }
        if (hy > 1e-3) {
          zHit = dot(vec3(hp.x, hy, hp.y) - uCam, uF);
          vec3 c;
          if (hy > hD - 1e-3) {
            float e = sdRound(hp - DEV_C, DEV_H, 0.7);
            c = vec3(0.082, 0.072, 0.128) + VIO * (0.45 * aa(abs(e + 0.16) - px, px) + 0.3 * aa(abs(e + 0.02) - px * 1.5, px));
            c += VIO * 0.05 * smoothstep(1.0, -3.0, hp.y);
            float sb = sdRound(hp, vec2(1.64), 0.14);
            c = mix(c, vec3(0.018, 0.016, 0.042), aa(sb, px));
            c += VIO * 0.5 * aa(abs(sb) - px, px);
            if (sb < 0.0) {
              vec2 kc = floor(hp + 1.5), kf = fract(hp + 1.5) - 0.5; float kd = sdRound(kf, vec2(0.37), 0.09);
              float order = mod((kc.x + kc.y * 3.0) * 4.0 + 2.0, 9.0), stp = mod(uTime * 1.7, 13.0);
              vec2 pk = floor(uPtr.xy + 1.5);
              float on = max(max(step(order + 0.5, stp) * step(stp, 10.5), step(abs(kc.x - pk.x), 0.1) * step(abs(kc.y - pk.y), 0.1) * uPtr.z), uKeys) * alive;
              float kAcc = step(kc.x, 0.5) * step(1.5, kc.y);
              vec3 kcol = mix(VIO, ACC, kAcc);
              float dim = 1.0 - 0.7 * uOk;
              c = mix(c, kcol * (0.12 + 0.6 * max(on, kAcc * 0.8)) * dim, aa(kd, px));
              c = mix(c, kcol * dim, aa(abs(kd) - px, px) * 0.7);
              float tick = min(sdSeg(hp, vec2(-0.8, 0.05), vec2(-0.25, 0.6)), sdSeg(hp, vec2(-0.25, 0.6), vec2(0.85, -0.65))) - 0.1;
              c = mix(c, MINT, aa(tick, px) * uOk);
            }
            vec2 bp = hp - vec2(0.0, 3.02); float br = length(bp);
            c = mix(c, vec3(0.03, 0.028, 0.06), aa(br - 0.5, px));
            float arc = fract(atan(bp.x, -bp.y) / TAU);
            float rg = aa(abs(br - 0.63) - 0.05, px);
            c = mix(c, VIO * 0.4, rg);
            c = mix(c, MINT, rg * max(step(arc, uConfirm) * step(0.001, uConfirm), uOk));
            c += MINT * 0.5 * uOk * aa(br - 0.5, px) * (0.6 + 0.4 * sin(uTime * 6.0));
            c = mix(c, vec3(0.02), aa(sdBox(hp - vec2(0.0, -1.98), vec2(0.34, 0.1)), px));
          } else {
            c = vec3(0.052, 0.046, 0.088) * (0.55 + 0.6 * hy / hD) + VIO * 0.25 * smoothstep(0.72, 1.0, hy / hD);
          }
          col = mix(col, c, deco);
        }
      }
    }
`;

/**
 * Its object as voxels: nine raised key caps (the plan's pieces, the orange one orange) on the slab, and the slab in
 * pieces about 0.33 across (0.66 below 900 px), cut at the floor's cell lines; the slab's rounded corners are left to
 * the pieces that lie inside them.
 */
export function ledgerVoxels(narrow: boolean): { inn: Vox[] } {
  const kit = createKit(narrow, 2026);
  const fly = rgbs(palette.flight);
  const len = 0.36 * kit.q;
  /** A span cut at the cell lines, each part into pieces about `len` long: [lo, hi] per piece. */
  const spans = (lo: number, hi: number) => {
    const cuts = [lo, ...[-1.5, -0.5, 0.5, 1.5, 2.5, 3.5].filter((c) => c > lo && c < hi), hi];
    return cuts.slice(1).flatMap((c, i) => {
      const m = Math.max(1, Math.round((c - cuts[i]) / len));
      return Array.from({ length: m }, (_, k) => [cuts[i] + ((c - cuts[i]) * k) / m, cuts[i] + ((c - cuts[i]) * (k + 1)) / m]);
    });
  };
  const slab: Vox[] = [];
  for (const [z0, z1] of spans(-2.1, 4))
    for (const [x0, x1] of spans(-1.95, 1.95)) {
      const x = (x0 + x1) / 2;
      const z = (z0 + z1) / 2;
      const dx = Math.abs(x) - 1.25;
      const dz = Math.abs(z - 0.95) - 2.35;
      // Inside the rounded slab (its corners cut at radius 0.7).
      if (Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0) - 0.7 < 0)
        slab.push({ p: [x, 0.17, z], s: [x1 - x0, 0.34, z1 - z0], c: [0.1, 0.09, 0.165], f: kit.pick(fly), part: "slab", k: "box" });
    }
  const keys = planPieces(kit, 0.74, 0.05, 0.365, () => [0.32, 0.27, 0.45], fly).map((v) => ({ ...v, part: "key" }));
  return { inn: [...keys, ...slab] };
}

export const createEra: EraFactory = () => {
  performance.mark(MARKER);
  const copy = site.work.eras.stage.ledger;
  let c: Confirm = { confirming: false, ring: 0, ok: 0, hold: 0, blocks: 0 };
  let chain = 1;
  /** A still frame has every key lit. */
  let keys = 0;

  const era: EraModule = {
    id: "ledger",
    pose: { yaw: -40, pitch: 41, zoom: 0.9, tz: 0.8 },
    glsl: { head: HEAD, seep: SEEP, object: OBJECT, alive: "", accGlow: "1.0 - rest * 0.75" },
    uniforms: ["uChain", "uConfirm", "uOk", "uKeys"],
    update(f: EraFrame) {
      c = stepConfirm(c, f.real, f.still);
      chain = chainLength(f.stages[0], f.progress, c.blocks);
      keys = f.still ? 1 : 0;
      // The keys run in sequence and the newest block breathes while the era is on stage.
      return f.w > 0.002 && !f.still && (f.quality > 0 || c.confirming || c.hold > 0);
    },
    upload(gl, at) {
      gl.uniform1f(at.uChain, chain);
      gl.uniform1f(at.uConfirm, c.ring);
      gl.uniform1f(at.uOk, c.ok);
      gl.uniform1f(at.uKeys, keys);
    },
    voxels: ledgerVoxels,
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
