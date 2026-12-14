/**
 * The intro's loader: how many of the cube's cells have filled. Pure and clocked
 * by the caller (seconds, any origin), so the scene, the css tier and the tests
 * share it.
 *
 * Cells fill as real work completes, and the fill never outruns the clock: the
 * whole grid takes at least `intro.min`, and the loader gives up waiting at
 * `intro.cap`, counted from when the page began waiting (`waited` before the
 * first frame, so a slow start eats into the cap and not into the minimum).
 */
import { intro } from "./tokens";

export type LoadTask = "fonts" | "compile" | "frame";
export const LOAD_TASKS: readonly LoadTask[] = ["fonts", "compile", "frame"];

export interface LoaderState {
  /** Cells filled, 0..total. */
  filled: number;
  /** The clock time every cell was filled (index = fill order), -Infinity once skipped. */
  times: readonly number[];
  /** When the last cell filled (L), or null while loading. Latched. */
  loadedAt: number | null;
}

export interface Loader {
  /** Starts the clock. `waited` is seconds the page has already been waiting. */
  begin(now: number, waited?: number): void;
  complete(task: LoadTask): void;
  /** Fills everything at once (a key, a click, a repeat visit). */
  skip(): void;
  step(now: number): LoaderState;
  readonly begun: boolean;
}

export function createLoader(total: number): Loader {
  const done = new Set<LoadTask>();
  const times: number[] = [];
  let start: number | null = null;
  let waited = 0;
  let loadedAt: number | null = null;
  let skipped = false;

  const state = (filled: number): LoaderState => ({ filled, times, loadedAt });

  return {
    get begun() {
      return start !== null || skipped;
    },
    begin(now, before = 0) {
      if (start !== null) return;
      start = now;
      waited = before;
    },
    complete(task) {
      done.add(task);
    },
    skip() {
      skipped = true;
    },
    step(now) {
      if (skipped) {
        while (times.length < total) times.push(-Infinity);
        loadedAt = -Infinity;
        return state(total);
      }
      if (start === null) return state(0);
      const visible = Math.max(0, now - start);
      const capped = (visible + waited) * 1000 >= intro.cap;
      const real = Math.round((done.size / LOAD_TASKS.length) * total);
      const pace = Math.floor((visible * 1000 * total) / intro.min);
      const filled = capped ? total : Math.min(total, real, pace);
      while (times.length < filled) times.push(now);
      if (filled >= total && loadedAt === null) loadedAt = now;
      return state(filled);
    },
  };
}
