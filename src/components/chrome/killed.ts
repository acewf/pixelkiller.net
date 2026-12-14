/**
 * Which cells have been killed this session. The set lives in chromeState (it drives `NN KILLED`
 * and the cursor's OPEN); this keeps it in sessionStorage so a killed cell stays hollow after the
 * panel and Back, and across a reload. A new tab starts with every cell alive.
 */
import { CELL_COUNT } from "../../content/career";
import { chromeState } from "./chromeState";

export const KILLED_KEY = "pk-killed";

/** Parses the stored list, dropping anything that is not a cell index. */
export function parseKilled(raw: string | null | undefined): number[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return [...new Set(value.filter((v): v is number => Number.isInteger(v) && v >= 0 && v < CELL_COUNT))];
  } catch {
    return [];
  }
}

function read(): number[] {
  try {
    return parseKilled(sessionStorage.getItem(KILLED_KEY));
  } catch {
    return []; // storage blocked: kills last until the page is left
  }
}

function write(indices: Iterable<number>): void {
  try {
    sessionStorage.setItem(KILLED_KEY, JSON.stringify([...indices]));
  } catch {
    /* storage is blocked or full: the kill still shows for this page */
  }
}

/** Loads the session's killed cells into chromeState (once per page load). */
export function restoreKilled(): void {
  const stored = read();
  const known = chromeState.get().killed;
  // Keep what this page already killed (a kill can land before hydration finishes restoring).
  const merged = new Set([...stored, ...known]);
  if (merged.size !== known.size || stored.some((i) => !known.has(i))) chromeState.setKilled(merged);
}

/** Marks a cell killed: updates the readout and cursor, and remembers it for the session. True for a new kill. */
export function killCell(index: number): boolean {
  if (chromeState.get().killed.has(index)) return false; // reopening a dead cell is not a new kill
  const next = new Set(chromeState.get().killed);
  next.add(index);
  chromeState.setKilled(next);
  write(next);
  return true;
}
