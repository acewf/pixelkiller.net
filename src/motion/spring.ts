/**
 * A damped spring for things that trail the pointer (the cursor's ticks).
 * Semi-implicit Euler, sub-stepped so a long frame cannot make it explode.
 */

export interface SpringState {
  value: number;
  velocity: number;
}

export interface SpringOptions {
  /** Pull toward the target; higher is quicker. */
  stiffness: number;
  /** 1 is critically damped; below 1 overshoots a little. */
  damping: number;
}

/** Quick with a small overshoot: the cursor ticks and other things on `ease-snap`. */
export const SNAPPY: SpringOptions = { stiffness: 420, damping: 0.72 };

const SUBSTEP = 1 / 240;

/** Advances `state` toward `target` by `dt` seconds. Returns true while it is still moving. */
export function stepSpring(state: SpringState, target: number, dt: number, { stiffness, damping }: SpringOptions): boolean {
  const steps = Math.max(1, Math.ceil(dt / SUBSTEP));
  const h = dt / steps;
  const c = 2 * Math.sqrt(stiffness) * damping;
  for (let i = 0; i < steps; i++) {
    state.velocity += (-stiffness * (state.value - target) - c * state.velocity) * h;
    state.value += state.velocity * h;
  }
  if (Math.abs(state.value - target) < 0.01 && Math.abs(state.velocity) < 0.05) {
    state.value = target;
    state.velocity = 0;
    return false;
  }
  return true;
}
