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
  /**
   * Multisampling for a canvas made without it (the era stage at Q2): once the GPU has accepted the buffer (a few frames
   * after the first call), `redraw` draws into a buffer with this many samples (capped at the GPU's, and at 4) and
   * resolves it into the canvas, so the canvas (and a kept buffer's snapshot) holds the frame as before. 0 or 1: none.
   */
  setSamples(samples: number): void;
  /** The samples `redraw` draws with this frame (0: none of the stage's own; the canvas's antialias is the context's). */
  readonly samples: number;
  /**
   * Runs a draw that covers the whole canvas in the frame's buffer, the multisampled one if there is one, and resolves
   * it into the canvas. A frame that draws nothing does not call it, so the canvas keeps what it holds.
   */
  redraw<T>(draw: () => T): T;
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
  /**
   * What must be on screen for frames to be drawn: the canvas itself by default. A canvas that is part of the page and is
   * moved over the screen by its own frames (the era stage below 900 px) names what it draws instead, or a jump that left
   * it off screen would never draw the frame that brings it back.
   */
  watch?: readonly Element[];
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
  /** The last draw returned false: no frames until something invalidates. */
  let parked = false;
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

  // Multisampling of the stage's own: a framebuffer with a colour and a depth renderbuffer, sized with the canvas.
  // Its colour matches the canvas's (RGB8 opaque, RGBA8 with alpha), as a resolve into the canvas requires.
  let wantSamples = 0;
  let samples = 0;
  /**
   * Read once: a getParameter is a synchronous round trip to the GPU process, and sizeMsaa runs on every frame. A context
   * lost at creation answers null: assume WebGL2's guaranteed 4 rather than drawing without MSAA all session.
   */
  const maxSamplesRead: unknown = gl.getParameter(gl.MAX_SAMPLES);
  const maxSamples = typeof maxSamplesRead === "number" ? maxSamplesRead : 4;
  /** The GPU refused (an incomplete buffer, or a resolve that errs): the session draws without, never asking again. */
  let refused = false;
  let msaa: { fb: WebGLFramebuffer; color: WebGLRenderbuffer; depth: WebGLRenderbuffer; w: number; h: number; n: number } | null = null;
  /**
   * The GPU's verdict on the buffer is asked without waiting for it. Completeness and errors are synchronous round trips
   * to the GPU process that queue behind everything sent before them: asked on the frame that allocated the buffer, in
   * the load window, they made it a 90 to 100 ms frame. So each allocation (and the first resolve) sets a fence, and the
   * check runs at the start of the first frame that finds the GPU past it (`checkMsaa`). Until a buffer has passed once
   * (`verified`), frames draw straight into the canvas: none lands in a buffer the GPU may refuse.
   */
  let pending: { sync: WebGLSync; check: "complete" | "resolve" } | null = null;
  let verified = false;
  /** The first resolve is checked once: a browser that refuses it draws without from the next check on. */
  let resolveChecked = false;
  const fence = (check: "complete" | "resolve") => {
    if (pending) gl.deleteSync(pending.sync);
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush(); // WebKit signals a fence only once it has been flushed (program.ts)
    pending = sync ? { sync, check } : null;
  };
  const freeMsaa = () => {
    if (!gl.isContextLost()) {
      if (msaa) {
        gl.deleteFramebuffer(msaa.fb);
        gl.deleteRenderbuffer(msaa.color);
        gl.deleteRenderbuffer(msaa.depth);
      }
      if (pending) gl.deleteSync(pending.sync);
    }
    msaa = null;
    pending = null;
    samples = 0;
  };
  const sizeMsaa = () => {
    const n = refused ? 0 : Math.min(wantSamples, 4, maxSamples);
    if (n < 2) return freeMsaa();
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    if (msaa && msaa.w === w && msaa.h === h && msaa.n === n) return;
    msaa ??= { fb: gl.createFramebuffer(), color: gl.createRenderbuffer(), depth: gl.createRenderbuffer(), w, h, n };
    Object.assign(msaa, { w, h, n });
    const attrs = gl.getContextAttributes();
    gl.bindRenderbuffer(gl.RENDERBUFFER, msaa.color);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, attrs?.alpha ? gl.RGBA8 : gl.RGB8, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, msaa.depth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaa.fb);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, msaa.color);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, msaa.depth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    fence("complete");
  };
  /** Runs a fenced check once the GPU is past its fence (a few frames at most): true while one is still pending. */
  const checkMsaa = (): boolean => {
    if (!pending) return false;
    if (gl.getSyncParameter(pending.sync, gl.SYNC_STATUS) !== gl.SIGNALED) return true;
    const { check } = pending;
    gl.deleteSync(pending.sync);
    pending = null;
    if (!msaa) return false;
    let ok: boolean;
    if (check === "complete") {
      gl.bindFramebuffer(gl.FRAMEBUFFER, msaa.fb);
      ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      // The first pass switches the frames over to it: draw this one again, multisampled.
      if (ok && !verified) {
        verified = true;
        dirty = true;
      }
    } else {
      resolveChecked = true;
      ok = gl.getError() === gl.NO_ERROR;
    }
    if (!ok) {
      refused = true;
      freeMsaa();
      dirty = true;
    }
    return false;
  };
  const redraw = <T,>(run: () => T): T => {
    if (!msaa || !verified) return run();
    gl.bindFramebuffer(gl.FRAMEBUFFER, msaa.fb);
    const result = run();
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaa.fb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.blitFramebuffer(0, 0, msaa.w, msaa.h, 0, 0, msaa.w, msaa.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    // Its samples are not needed after the resolve (every frame covers the whole buffer): a tiler need not keep them.
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!resolveChecked && !pending) fence("resolve");
    return result;
  };

  const tick = () => {
    raf = 0;
    if (!draw || !visible || lost || disposed) return;
    const checking = checkMsaa();
    const { dpr, width, height } = backingSize();
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      dirty = true;
    }
    // A still or parked loop that ticks only for a pending check draws nothing until it passes (or something changes).
    if ((still || parked) && !dirty) {
      if (checking) schedule();
      return;
    }
    dirty = false;
    sizeMsaa();
    samples = verified ? (msaa?.n ?? 0) : 0;
    const now = performance.now();
    const result = draw({
      time: still ? 0 : (now - startedAt) / 1000,
      shaderTime: still ? 0 : ((now - shaderEpoch) / 1000) % SHADER_WRAP,
      width: gl.drawingBufferWidth,
      height: gl.drawingBufferHeight,
      dpr,
      still,
    });
    parked = result === false;
    if ((!still && !parked) || pending) schedule();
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
  const onScreen = new Set<Element>();
  const visibility = new IntersectionObserver((entries) => {
    const wasVisible = visible;
    for (const entry of entries) onScreen[entry.isIntersecting ? "add" : "delete"](entry.target);
    visible = onScreen.size > 0;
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
  for (const el of options.watch ?? [canvas]) visibility.observe(el);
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
    setSamples(next) {
      if (next === wantSamples) return;
      wantSamples = next;
      invalidate();
    },
    get samples() {
      return samples;
    },
    redraw,
    dispose() {
      disposed = true;
      freeMsaa();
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
