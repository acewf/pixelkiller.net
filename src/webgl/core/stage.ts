export interface StageFrame {
  /** Seconds since the stage started, unwrapped (JS doubles): use for phases and rotations. 0 while still. */
  time: number;
  /**
   * Seconds for shader uniforms, kept small for float32: rebased only while the
   * canvas is off-screen or the tab hidden (and just before it shows again), so
   * the jump is never seen. 0 while still.
   */
  shaderTime: number;
  /** Drawing-buffer size in device pixels (what the browser actually allocated). */
  width: number;
  height: number;
  dpr: number;
  /** prefers-reduced-motion: one representative frame, redrawn only on change. */
  still: boolean;
}

/** A WebGL2 context plus the render loop every renderer shares. */
export interface Stage {
  readonly gl: WebGL2RenderingContext;
  readonly canvas: HTMLCanvasElement;
  /** True once the context has been lost: GL objects made before that died with it. */
  readonly contextLost: boolean;
  /**
   * Starts the loop. A draw that returns `false` parks it: no further frames
   * until invalidate() (or a resize, or the canvas coming back on screen).
   */
  start(draw: (frame: StageFrame) => void | false): void;
  /** Request a redraw (needed while still, while parked, or after an input changes). */
  invalidate(): void;
  /** Changes the device-pixel-ratio cap (the quality ladder lowers it) and redraws. */
  setMaxDpr(maxDpr: number): void;
  /** Stops the loop and observers. Leaves the context alive so the canvas can be mounted again. */
  dispose(): void;
}

/**
 * The default attribute set: opaque, no MSAA, no depth or stencil (the band
 * scenes are additive point clouds), and no context at all rather than a
 * software-rendered one.
 *
 * A canvas keeps the attributes of its first getContext call, so a renderer
 * remounted on the same canvas (StrictMode, theme change, context restore)
 * must ask for exactly the set it asked for the first time. Each canvas
 * therefore has one set: the renderer that owns it passes the same constant to
 * createStage and isCanvasContextLost.
 */
export const POINT_ATTRIBUTES: WebGLContextAttributes = {
  alpha: false,
  antialias: false,
  depth: false,
  stencil: false,
  premultipliedAlpha: false,
  failIfMajorPerformanceCaveat: true,
};

/**
 * The cube scene's set: a transparent canvas over the page (premultiplied, so
 * light can be added to it), a depth buffer for the cells, and MSAA for their edges.
 */
export const SCENE_ATTRIBUTES: WebGLContextAttributes = {
  alpha: true,
  antialias: true,
  depth: true,
  stencil: false,
  premultipliedAlpha: true,
  failIfMajorPerformanceCaveat: true,
};

/**
 * The cube scene's set where html-in-canvas runs the page transitions: the drawing buffer is kept, so the
 * transition can copy the cube's last frame into the snapshot of the page (the cube is WebGL, not DOM, and a
 * buffer that is not kept reads back blank outside the frame that drew it). Only the hic stage pays for it.
 */
export const SCENE_ATTRIBUTES_KEPT: WebGLContextAttributes = { ...SCENE_ATTRIBUTES, preserveDrawingBuffer: true };

/**
 * The set for this page's cube canvas; the same on every mount of one canvas, as a context's attributes are fixed by its first.
 * The buffer is kept only where the hic stage is the one running (`<html data-run-tier>`, set by the tier enhancer before
 * the cube mounts): a browser that can run it but is served another tier (a pinned `?tier=overlay`) never snapshots.
 */
export const sceneAttributes = (): WebGLContextAttributes =>
  document.documentElement.dataset.runTier === "hic" ? SCENE_ATTRIBUTES_KEPT : SCENE_ATTRIBUTES;

export interface StageOptions {
  /** Context attributes; the same object (or an equal one) on every mount of one canvas. */
  attributes?: WebGLContextAttributes;
  /** Cap on devicePixelRatio. */
  maxDpr?: number;
}

/**
 * Whether the canvas's context is lost. Asks with the attributes the stage
 * used, so the check can never create a context configured any other way.
 */
export function isCanvasContextLost(
  canvas: HTMLCanvasElement,
  attributes: WebGLContextAttributes = POINT_ATTRIBUTES,
): boolean {
  return canvas.getContext("webgl2", attributes)?.isContextLost() ?? false;
}

const DEFAULT_MAX_DPR = 1.5;
/** Rebase the shader clock once it is this old (s), but only where the jump cannot be seen. */
const SHADER_REBASE_AFTER = 3600;
/** Hard wrap (s), reachable only by a canvas left on screen for a whole day. */
const SHADER_WRAP = 86_400;

/** Leaves the shared context clean for whichever renderer mounts next. */
function resetState(gl: WebGL2RenderingContext) {
  gl.disable(gl.BLEND);
  gl.useProgram(null);
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
}

/**
 * Creates the stage on `canvas`. A lost context pauses drawing; remounting on
 * restore (with fresh GL objects) is the owner's job, see mountScene.
 */
export function createStage(canvas: HTMLCanvasElement, options: StageOptions = {}): Stage | null {
  const gl = canvas.getContext("webgl2", options.attributes ?? POINT_ATTRIBUTES);
  if (!gl || gl.isContextLost()) return null;
  resetState(gl);

  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let still = motion.matches;
  let visible = false; // until the IntersectionObserver reports
  let dirty = true;
  let lost = false;
  let disposed = false;
  let raf = 0;
  let maxDpr = options.maxDpr ?? DEFAULT_MAX_DPR;
  let draw: ((frame: StageFrame) => void | false) | null = null;
  const startedAt = performance.now();
  let shaderEpoch = startedAt;

  // Size comes from a ResizeObserver, so an idle stage never touches layout.
  let { width: cssWidth, height: cssHeight } = canvas.getBoundingClientRect();
  const backingSize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    return { dpr, width: Math.max(1, Math.round(cssWidth * dpr)), height: Math.max(1, Math.round(cssHeight * dpr)) };
  };

  const tick = () => {
    raf = 0;
    if (!draw || !visible || lost || disposed) return;
    const { dpr, width, height } = backingSize();
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      dirty = true;
    }
    if (still && !dirty) return;
    dirty = false;
    const now = performance.now();
    const result = draw({
      time: still ? 0 : (now - startedAt) / 1000,
      shaderTime: still ? 0 : ((now - shaderEpoch) / 1000) % SHADER_WRAP,
      width: gl.drawingBufferWidth,
      height: gl.drawingBufferHeight,
      dpr,
      still,
    });
    if (!still && result !== false) schedule();
  };

  // Frames are requested only while there is something to draw: on screen, and
  // either animating or invalidated. Observers and invalidate() restart the loop.
  const schedule = () => {
    if (!raf && draw && visible && !lost && !disposed) raf = requestAnimationFrame(tick);
  };
  const invalidate = () => {
    dirty = true;
    schedule();
  };

  // Restart the shader clock whenever nobody can see the jump: while off-screen,
  // and just before the first frame after coming back on screen or to the tab.
  const rebaseIfStale = () => {
    const now = performance.now();
    if ((now - shaderEpoch) / 1000 > SHADER_REBASE_AFTER) shaderEpoch = now;
  };

  const onMotionChange = () => {
    still = motion.matches;
    invalidate();
  };
  const visibility = new IntersectionObserver((entries) => {
    const wasVisible = visible;
    for (const entry of entries) visible = entry.isIntersecting;
    if (visible !== wasVisible) rebaseIfStale();
    if (visible) invalidate();
  });
  const onDocumentVisibility = () => {
    if (document.visibilityState === "visible") rebaseIfStale();
  };
  const resize = new ResizeObserver((entries) => {
    const box = entries[entries.length - 1].contentRect;
    cssWidth = box.width;
    cssHeight = box.height;
    const { width, height } = backingSize();
    if (width !== canvas.width || height !== canvas.height) invalidate();
  });

  // A devicePixelRatio change (zoom, moving to another display) resizes nothing,
  // so watch the current ratio and re-arm the query after every change.
  let ratio: MediaQueryList | null = null;
  const onRatioChange = () => {
    watchRatio();
    invalidate();
  };
  const watchRatio = () => {
    ratio?.removeEventListener("change", onRatioChange);
    ratio = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    ratio.addEventListener("change", onRatioChange);
  };

  const onLost = (event: Event) => {
    event.preventDefault(); // lets the browser restore the context
    lost = true;
    cancelAnimationFrame(raf);
    raf = 0;
  };

  motion.addEventListener("change", onMotionChange);
  document.addEventListener("visibilitychange", onDocumentVisibility);
  visibility.observe(canvas);
  resize.observe(canvas);
  watchRatio();
  canvas.addEventListener("webglcontextlost", onLost);

  return {
    gl,
    canvas,
    get contextLost() {
      return lost || gl.isContextLost();
    },
    start(fn) {
      draw = fn;
      schedule();
    },
    invalidate,
    setMaxDpr(next) {
      if (next === maxDpr) return;
      maxDpr = next;
      invalidate();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      raf = 0;
      visibility.disconnect();
      resize.disconnect();
      motion.removeEventListener("change", onMotionChange);
      document.removeEventListener("visibilitychange", onDocumentVisibility);
      ratio?.removeEventListener("change", onRatioChange);
      canvas.removeEventListener("webglcontextlost", onLost);
      if (!gl.isContextLost()) resetState(gl);
    },
  };
}

/**
 * Gives the GPU context back as soon as its canvas is going away. Browsers cap live contexts per page,
 * and a context that is merely unreferenced lingers until it is collected. Only for a canvas that will
 * not be mounted again: a lost context cannot be used.
 */
export function releaseContext(canvas: HTMLCanvasElement): void {
  const gl = canvas.getContext("webgl2");
  if (gl && !gl.isContextLost()) gl.getExtension("WEBGL_lose_context")?.loseContext();
}
