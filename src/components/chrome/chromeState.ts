/**
 * What the chrome layer shows and the cursor reacts to: the pointer, the cell
 * under it, the kill state, the intro's fill. One small store, no React: the
 * readout and the cursor write to the DOM directly, because these values change
 * every pointer move and nothing here should re-render the page.
 *
 * The scene feeds it (CubeStage); the kill work (#23) calls `setKilled`; the era rail
 * (components/eras) sets the era under the viewport's centre and the ground under the chrome.
 */
import { CELL_COUNT, career, type ChapterId } from "../../content/career";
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
  /** The era under the viewport's centre while Work is: `n = 0` on the bare floor before the first era; null outside Work. */
  era: ChromeEra | null;
  /** The ground under the chrome's top, middle and bottom (CSS colours), or null where the page sets none. */
  ground: ChromeGround | null;
  /** Each era's build (0..1, newest first) while the era stage draws them; null where it does not run (builds read 1). */
  builds: readonly number[] | null;
  /** A short answer the readout shows over everything else (`COPIED`), or null. */
  notice: string | null;
}

export interface ChromeEra {
  /** 1..9, or 0 on the bare floor. */
  n: number;
  /** The era's name, or the bare floor's. */
  name: string;
  /** How far its build is, 0..1 (1 until the era stage drives it). */
  build: number;
}

export interface ChromeGround {
  top: string;
  mid: string;
  bot: string;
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
  /** `ERA 04 / 09` in Work (it replaces the cell and kill counts there), else empty. */
  era: string;
  /** `GAMESYS` in Work, else empty. */
  eraName: string;
  /** `BUILD 072` in Work, else empty. */
  build: string;
}

type ReadoutState = Pick<ChromeSnapshot, "pointer" | "killed" | "loading"> & { era?: ChromeEra | null; builds?: readonly number[] | null };

/** Below this build an era is not on stage (the era stage's own threshold). */
const ON_STAGE = 0.002;

/**
 * The era the stage is drawing, where it runs: the most built one, so a hand-over names the era arriving as soon as
 * it is the larger of the two (the floor-to-Undrd hand-over reads UNDRD, not the bare floor), and the bare floor only
 * where no era is on stage at all.
 */
function builtEra(builds: readonly number[], datum: string): ChromeEra {
  let best = -1;
  builds.forEach((w, i) => {
    if (w > ON_STAGE && (best < 0 || w > builds[best])) best = i;
  });
  const ch = career.chapters[best];
  return ch ? { n: best + 1, name: ch.name, build: builds[best] } : { n: 0, name: datum, build: 0 };
}

/** The readout's idle text, in parts so the narrow layout can keep just the kill count, or in Work just the era. */
export function readoutParts(copy: SiteContent["chrome"]["readout"], s: ReadoutState): ReadoutParts {
  if (s.loading !== null) return { main: `${copy.loading} ${pad(s.loading, 2)} / ${CELL_COUNT}`, cells: "", killed: "", era: "", eraName: "", build: "" };
  const era = s.era && s.builds ? builtEra(s.builds, copy.datum) : (s.era ?? null);
  const build = era ? (era.n > 0 ? (s.builds?.[era.n - 1] ?? era.build) : 0) : 0;
  return {
    main: `${copy.x} ${pad(s.pointer.x, 4)} ${copy.y} ${pad(s.pointer.y, 4)}`,
    cells: era ? "" : `${CELL_COUNT} ${copy.cells}`,
    killed: era ? "" : `${pad(s.killed.size, 2)} ${copy.killed}`,
    // Before era 1 (the datum floor between the hero and Work) there is no era number to show.
    era: era && era.n > 0 ? `${copy.era} ${pad(era.n, 2)} / ${pad(career.chapters.length, 2)}` : "",
    eraName: era ? era.name : "",
    build: era ? `${copy.build} ${pad(build * 100, 3)}` : "",
  };
}

/** The idle line as one string: `X 0412 Y 0233 · 27 CELLS · 03 KILLED`, or in Work `X 0412 Y 0233 · ERA 04 / 09 · GAMESYS · BUILD 072`. */
export function readoutLine(copy: SiteContent["chrome"]["readout"], s: ReadoutState): string {
  const { main, cells, killed, era, eraName, build } = readoutParts(copy, s);
  return [main, cells, killed, era, eraName, build].filter(Boolean).join(" · ");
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

/**
 * The chip the cursor's label carries over a project cell (#28): the era the cell's colour stands for, as
 * `03 · SQUARE ENIX · 2018–25` (the main role's years, the end shortened; `present` for an open one). Null over a
 * hollow cell.
 */
export function cellChip(index: number, present: string): { text: string; era: ChapterId } | null {
  const project = career.projects.find((p) => p.cell[1] * 9 + p.cell[2] * 3 + p.cell[0] === index);
  const chapter = project && career.chapters.find((ch) => ch.roles[0] === project.role);
  const role = chapter && career.roles.find((r) => r.id === chapter.roles[0]);
  if (!chapter || !role) return null;
  const end = role.end ? String(role.end.year).slice(2) : present;
  return { text: `${pad(chapter.n, 2)} · ${chapter.name} · ${role.start.year}–${end}`, era: chapter.id };
}

function createChromeState() {
  let snapshot: ChromeSnapshot = {
    pointer: { x: 0, y: 0 },
    cell: null,
    dragging: false,
    killed: new Set(),
    loading: null,
    era: null,
    ground: null,
    builds: null,
    notice: null,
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
    /** The era under the viewport's centre (the era rail calls this), or null outside Work. */
    setEra: (era: ChromeEra | null) => {
      const now = snapshot.era;
      if (now === era || (now && era && now.n === era.n && now.name === era.name && now.build === era.build)) return;
      set({ era });
    },
    /** Each era's build, as the era stage draws them (rounded to the readout's 0.001), or null once it stops. */
    setBuilds: (builds: readonly number[] | null) => {
      const now = snapshot.builds;
      if (now === builds || (now && builds && now.length === builds.length && now.every((b, i) => b === builds[i]))) return;
      set({ builds });
    },
    /** A short answer for the readout (Contact's email copy), or null to clear it. */
    setNotice: (notice: string | null) => {
      if (snapshot.notice !== notice) set({ notice });
    },
    /** The ground under the chrome (components/eras/ground.ts calls this), or null where the page sets none. */
    setGround: (ground: ChromeGround | null) => {
      const now = snapshot.ground;
      if (now === ground || (now && ground && now.top === ground.top && now.mid === ground.mid && now.bot === ground.bot)) return;
      set({ ground });
    },
  };
}

export const chromeState = createChromeState();
