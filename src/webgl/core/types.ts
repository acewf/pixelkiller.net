export type Rgb = readonly [number, number, number];

/** Scene colours, read from the theme's --pk-* custom properties at mount. */
export interface ScenePalette {
  ground: Rgb;
  ink: Rgb;
  muted: Rgb;
  accent: Rgb;
}

/** Rectangle in normalised device coordinates (y up), x0 < x1 and y0 < y1. */
export interface NdcRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** One of the cube's 27 cells, as the scene reports it. */
export interface CellInfo {
  /** 0..26, `y * 9 + z * 3 + x`. */
  index: number;
  /** [x, y, z] as in content/career.ts. */
  cell: readonly [number, number, number];
  /** The project that fills the cell, or null for a hollow cell. */
  slug: string | null;
  title: string | null;
}

/** `enter` and `leave` follow the hovered cell; `press` is a click or tap on it. */
export interface CellEvent {
  kind: "enter" | "leave" | "press";
  cell: CellInfo;
}

/** Quality ladder step: 2 everything, 1 no reflection and half the dust, 0 no dust or torch. */
export type QualityLevel = 0 | 1 | 2;

/** Where the cube scene's intro is: loading (the plan fills), playing (the tilt and settle), or done. */
export type IntroPhase = "load" | "play" | "done";

export interface IntroOptions {
  /** False when the intro is skipped (a repeat visit, reduced motion): the scene starts at its final frame. */
  play: boolean;
  /** Resolves when the page's fonts are ready: one of the three real tasks the loader waits on. */
  fonts: Promise<unknown>;
  /** Milliseconds the page has already waited before the scene could draw (counts toward the cap). */
  waited?: () => number;
  /** The fill count (0..total) or the phase changed. `at` is the cube's centre on screen (fractions of the viewport, y down). */
  onChange?: (state: { phase: IntroPhase; filled: number; total: number; at?: readonly [number, number] }) => void;
}

export interface RendererOptions {
  palette: ScenePalette;
  /** Cube scene: the hovered cell changed, or a cell was pressed. */
  onCell?: (event: CellEvent) => void;
  /** Cube scene: sample frame times (see core/perf.ts) and expose them on `window.__pkPerf`. */
  perf?: boolean;
  /** Cube scene: plays the intro (see IntroOptions). Without it the scene starts at its final frame. */
  intro?: IntroOptions;
  /** Cube scene: pins the quality level and turns the ladder off. */
  quality?: QualityLevel;
}

/**
 * A WebGL scene that can be swapped per theme. Everything except mount and
 * dispose is optional: a renderer ignores the inputs it has no use for.
 */
export interface SceneRenderer {
  /**
   * Resolves true once the renderer is drawing, false when WebGL2 or its
   * shaders are unavailable (or it was disposed first). dispose() is always safe.
   */
  mount(canvas: HTMLCanvasElement, options: RendererOptions): Promise<boolean>;
  /** Pointer in canvas NDC. Inactive keeps the last position and only releases it. */
  setPointer?(x: number, y: number, active: boolean): void;
  /** 0 with the scene's section at the top of the viewport, 1 once scrolled past it; `height` is the section's (px). */
  setScroll?(progress: number, height?: number): void;
  /** Area to keep quiet behind foreground type, or null. */
  setSafeZone?(rects: NdcRect | readonly NdcRect[] | null): void;
  /**
   * Cube scene: the type's boxes as they sit at scroll 0 (NDC). When the cube would touch one
   * the scene switches to the stacked framing (cube above the headline).
   */
  setFraming?(rects: readonly NdcRect[]): void;
  /** Cube scene: Contact's finale, the cube standing in this box (NDC) as a scoreboard of the visit; null when it is off screen. */
  setFinale?(rect: NdcRect | null): void;
  /** Cube scene: hover a cell from outside the canvas (the plan view, a Work row), or release it with null. */
  setHover?(index: number | null): void;
  /** Cube scene: whether the pointer may hover and press cells (false while it is over a link or button). */
  setPickable?(pickable: boolean): void;
  /** Cube scene: presses the hovered cell (emits a `press` event). */
  press?(): void;
  /** Cube scene: orbit by dragging; `dx` and `dy` are the pointer's movement in CSS pixels. */
  drag?(phase: "start" | "move" | "end", dx?: number, dy?: number): void;
  /**
   * Cube scene: the cells that are dead. A dead cell is drawn as wire, like a hollow one; it keeps its
   * place and still reports hover. Set on load from the session, and after a kill.
   */
  setKilled?(indices: readonly number[]): void;
  /**
   * Cube scene: a cell was just killed. Marks it dead; this is also where the environment's response
   * (flash, shock ring, light dip, camera push, debris burst) is driven from. `total` is the controller's
   * transition total (ms); the response scales to it. Reduced motion only marks the cell dead.
   */
  kill?(index: number, options?: { total?: number }): void;
  /** Cube scene: steps the quality ladder by hand. */
  setQuality?(level: QualityLevel): void;
  /** Cube scene: ends the intro at once (a key or a click). */
  skipIntro?(): void;
  /** Cube scene: stops drawing while the stage is hidden or under 10% visible. */
  setPaused?(paused: boolean): void;
  dispose(): void;
}

export type RendererFactory = () => SceneRenderer;
