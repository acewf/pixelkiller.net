/**
 * What the chrome layer shows and the cursor reacts to: the pointer, the cell
 * under it, the kill state, the intro's fill. One small store, no React: the
 * readout and the cursor write to the DOM directly, because these values change
 * every pointer move and nothing here should re-render the page.
 *
 * The scene feeds it (CubeStage); the kill work (#23) calls `setKilled`.
 */
import { CELL_COUNT } from "../../content/career";
import type { SiteContent } from "../../content/site";

export interface HoveredCell {
  index: number;
  /** The project title, or null for a hollow cell. */
  title: string | null;
}

export interface ChromeSnapshot {
  pointer: { x: number; y: number };
  cell: HoveredCell | null;
  dragging: boolean;
  /** Indices of killed cells. */
  killed: ReadonlySet<number>;
  /** Cells filled while the intro loads (0..CELL_COUNT), or null once it is over. */
  loading: number | null;
}

type Listener = (snapshot: ChromeSnapshot) => void;

const pad = (n: number, width: number) => String(Math.max(0, Math.round(n))).padStart(width, "0");

/** The two-digit cell number shown in the readout and on the cursor. */
export const cellNumber = (index: number) => pad(index, 2);

export interface ReadoutParts {
  /** The pointer's position, or `LOAD 05 / 27` while the intro fills the plan. */
  main: string;
  /** `27 CELLS`, empty while loading. */
  cells: string;
  /** `03 KILLED`, empty while loading. */
  killed: string;
}

/** The readout's idle text, in parts so the narrow layout can keep just the kill count. */
export function readoutParts(copy: SiteContent["chrome"]["readout"], s: Pick<ChromeSnapshot, "pointer" | "killed" | "loading">): ReadoutParts {
  if (s.loading !== null) return { main: `${copy.loading} ${pad(s.loading, 2)} / ${CELL_COUNT}`, cells: "", killed: "" };
  return {
    main: `${copy.x} ${pad(s.pointer.x, 4)} ${copy.y} ${pad(s.pointer.y, 4)}`,
    cells: `${CELL_COUNT} ${copy.cells}`,
    killed: `${pad(s.killed.size, 2)} ${copy.killed}`,
  };
}

/** The idle line as one string: `X 0412 Y 0233 · 27 CELLS · 03 KILLED`. */
export function readoutLine(copy: SiteContent["chrome"]["readout"], s: Pick<ChromeSnapshot, "pointer" | "killed" | "loading">): string {
  const { main, cells, killed } = readoutParts(copy, s);
  return [main, cells, killed].filter(Boolean).join(" · ");
}

/** The readout while a solid cell is hovered: `CELL 05 LEDGER WALLET`. */
export const cellLine = (copy: SiteContent["chrome"]["readout"], cell: HoveredCell): string =>
  `${copy.cell} ${cellNumber(cell.index)} ${cell.title ?? ""}`.trim();

/** The cursor's label over a cell: `KILL 05`, `OPEN 05` once killed (pressing it reopens the project), `DRAG` while orbiting; none over a hollow cell. */
export function cursorLabel(
  copy: SiteContent["chrome"]["cursor"],
  s: Pick<ChromeSnapshot, "cell" | "dragging" | "killed">,
): string | null {
  if (s.dragging) return copy.drag;
  if (!s.cell || s.cell.title === null) return null;
  return `${s.killed.has(s.cell.index) ? copy.open : copy.kill} ${cellNumber(s.cell.index)}`;
}

function createChromeState() {
  let snapshot: ChromeSnapshot = {
    pointer: { x: 0, y: 0 },
    cell: null,
    dragging: false,
    killed: new Set(),
    loading: null,
  };
  const listeners = new Set<Listener>();
  const set = (next: Partial<ChromeSnapshot>) => {
    snapshot = { ...snapshot, ...next };
    for (const listener of listeners) listener(snapshot);
  };
  return {
    get: () => snapshot,
    subscribe(listener: Listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setPointer: (x: number, y: number) => set({ pointer: { x, y } }),
    setCell: (cell: HoveredCell | null) => set({ cell }),
    setDragging: (dragging: boolean) => set({ dragging }),
    /** The cells that have been killed (the kill work calls this): drives `NN KILLED` and the cursor's OPEN label. */
    setKilled: (indices: Iterable<number>) => set({ killed: new Set(indices) }),
    /** Intro fill count while loading; null when the intro is over. */
    setLoading: (filled: number | null) => set({ loading: filled }),
  };
}

export const chromeState = createChromeState();
