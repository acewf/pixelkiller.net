/**
 * The environment's response to a kill and to Back, as pure functions of time. No GL here: the cube
 * scene feeds the numbers to its shaders.
 *
 * The spec's times (issue #11, choreography 3 and 4) are for the first kill, 1,500 ms in total. A later
 * kill runs 1,100 ms and Back runs the controller's total, so every time here is scaled by
 * `total / 1500`: `t` is real milliseconds from the click and `total` is the controller's actual total.
 */
import { bezier, ease, kill as killTokens } from "../../motion/tokens";

/** The total the spec's times are written for. */
export const SPEC_TOTAL = killTokens.first;

export const FX = {
  /** White flash on the cell. */
  flash: 90,
  /** The cell shrinks to DEAD_SCALE. */
  shrink: 180,
  /** The camera pushes in by `pushAmount`. */
  push: 180,
  pushAmount: 0.04,
  /** The shock ring runs `ringRadius` units across the floor over this long, fading. */
  ring: 1100,
  ringRadius: 16,
  /** Scene light falls to `lightMin` between these. */
  lightFrom: 120,
  lightTo: 680,
  lightMin: 0.25,
  /** Dust takes its impulse and the debris flies out within this long. */
  debris: 1400,
  /** Back: light returns and the camera eases out between these (300 to 1,200 of 1,500). */
  backFrom: 300,
  backTo: 1200,
} as const;

/** How many shards a quality level throws (Q0 none, Q1 half). */
export const SHARDS = { max: 12, q2: 10, q1: 5, q0: 0 } as const;
export const shardCount = (quality: 0 | 1 | 2): number => (quality === 2 ? SHARDS.q2 : quality === 1 ? SHARDS.q1 : SHARDS.q0);

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const span = (at: number, from: number, to: number) => clamp01((at - from) / (to - from));

export interface KillFrame {
  /** Time on the spec's 1,500 ms timeline. */
  at: number;
  /** White flash on the killed cell, 1 to 0 over 90. */
  flash: number;
  /** The cell is wire from the end of the flash. */
  wire: boolean;
  /** Shrink progress 0..1 (to DEAD_SCALE). */
  shrink: number;
  /** Camera push progress 0..1 (times pushAmount is the distance cut). */
  push: number;
  /** Shock ring radius, world units. */
  ringRadius: number;
  /** Shock ring strength 0..1 (0 once it has gone). */
  ring: number;
  /** Scene light, 1 to lightMin. */
  light: number;
  /** Dust's radial impulse, world units. */
  kick: number;
  /** Debris progress 0..1, or -1 before and after. */
  debris: number;
  /** Every part of the response has finished: the scene holds the dipped state. */
  done: boolean;
}

/** The kill's environment at `t` ms from the click, for a transition of `total` ms. */
export function killAt(t: number, total: number = SPEC_TOTAL): KillFrame {
  const at = Math.max(0, t) * (SPEC_TOTAL / Math.max(1, total));
  const ringP = span(at, 0, FX.ring);
  const debrisP = span(at, 0, FX.debris);
  // The dust gets a quick push that dies away: at/280 · e^(1 - at/280) peaks at 1 when at = 280.
  const kickShape = at >= FX.debris ? 0 : (at / 280) * Math.exp(1 - at / 280) * (1 - span(at, 1000, FX.debris));
  return {
    at,
    // Holds near full and falls away in the last third, so a 90 ms flash is seen for most of it.
    flash: at >= FX.flash ? 0 : 1 - bezier(ease.in, at / FX.flash),
    wire: at >= FX.flash,
    shrink: bezier(ease.out, span(at, 0, FX.shrink)),
    push: bezier(ease.in, span(at, 0, FX.push)),
    ringRadius: FX.ringRadius * bezier(ease.out, ringP),
    ring: ringP >= 1 || at <= 0 ? 0 : 1 - ringP,
    light: 1 - (1 - FX.lightMin) * bezier(ease.inout, span(at, FX.lightFrom, FX.lightTo)),
    kick: 1.6 * kickShape,
    debris: at >= FX.debris ? -1 : debrisP,
    done: at >= FX.debris,
  };
}

export interface BackFrame {
  /** Scene light, lightMin to 1. */
  light: number;
  /** Camera push left, 1 to 0. */
  push: number;
  done: boolean;
}

/** The environment's return at `t` ms from the start of Back, for a Back of `total` ms. */
export function backAt(t: number, total: number = SPEC_TOTAL): BackFrame {
  const at = Math.max(0, t) * (SPEC_TOTAL / Math.max(1, total));
  const p = span(at, FX.backFrom, FX.backTo);
  return {
    light: FX.lightMin + (1 - FX.lightMin) * bezier(ease.inout, p),
    push: 1 - bezier(ease.out, p),
    done: at >= FX.backTo,
  };
}

/** Where a Back's relight starts and ends, in ms from the Back's start, for its `total`. */
export const backWindow = (total: number): { from: number; to: number } => {
  const k = total / SPEC_TOTAL;
  return { from: FX.backFrom * k, to: FX.backTo * k };
};

export interface Shard {
  /** Unit direction of flight (y is up). */
  dir: readonly [number, number, number];
  /** Units per second at launch. */
  speed: number;
  /** Edge length, world units. */
  size: number;
  /** Drawn as wire (about a third). */
  wire: boolean;
}

/** `n` shards from a seeded `random`: same burst every kill, so it reads as one move. */
export function makeShards(n: number, random: () => number): Shard[] {
  const out: Shard[] = [];
  for (let i = 0; i < n; i++) {
    const a = random() * Math.PI * 2;
    const up = 0.25 + random() * 0.75;
    const flat = Math.sqrt(1 - up * up * 0.5);
    out.push({
      dir: [Math.cos(a) * flat, up, Math.sin(a) * flat],
      speed: 5 + random() * 7,
      size: 0.14 + random() * 0.26,
      wire: random() < 0.34,
    });
  }
  return out;
}

const GRAVITY = 9;

/** A shard's offset from the killed cell and its edge length at `progress` (0..1 of the 1,400 ms). */
export function shardPose(shard: Shard, progress: number): { offset: [number, number, number]; scale: number } {
  const s = (progress * FX.debris) / 1000;
  // Drag: the burst slows as it goes (1 - e^-3s)/3 is the distance of a decaying speed.
  const run = (1 - Math.exp(-3 * s)) / 3;
  return {
    offset: [shard.dir[0] * shard.speed * run, shard.dir[1] * shard.speed * run - 0.5 * GRAVITY * s * s * 0.5, shard.dir[2] * shard.speed * run],
    scale: shard.size * (1 - bezier(ease.in, progress)),
  };
}
