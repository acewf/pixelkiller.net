import { resolveTheme, type ThemeDefinition } from "@/theme/themes";
import { readScenePalette } from "@/webgl/core/palette";
import { isCanvasContextLost, releaseContext } from "@/webgl/core/stage";

/**
 * The stage loop, for the era stage's director: this chunk already carries it, and the director takes it from here
 * rather than shipping a second copy in its own chunk.
 */
export { createStage } from "@/webgl/core/stage";
import type { RendererFactory, RendererOptions, SceneRenderer } from "@/webgl/core/types";

/** A lost context the browser has not restored by then is treated as gone for good. */
const RESTORE_TIMEOUT_MS = 10_000;
/** Without requestIdleCallback the scene mounts this long (ms) after the page settles. */
const IDLE_FALLBACK = 200;

export interface SceneController {
  /** The live renderer, or null while starting, while the context is lost, or without WebGL. */
  renderer(): SceneRenderer | null;
  dispose(): void;
}

/**
 * "on": drawing. "lost": the GPU context dropped and will come back (keep the
 * layout). "off": WebGL2 is unavailable or the scene failed to start.
 */
export type SceneStatus = "on" | "lost" | "off";

interface MountHooks {
  /** Passed to the renderer with the palette (cell events, the `?perf` flag, a pinned quality). */
  options?: Omit<RendererOptions, "palette">;
  /** The context attributes the renderer's canvas was created with (see createStage). */
  attributes?: WebGLContextAttributes;
  onStatus?: (status: SceneStatus, renderer: SceneRenderer | null) => void;
}

/** Runs `task` when the browser is idle (at the latest after `timeout` ms), off the hydration path. */
function whenIdle(task: () => void, timeout = 1200): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(task, { timeout });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(task, IDLE_FALLBACK);
  return () => window.clearTimeout(id);
}

/** Runs `task` as soon as the current one is done. */
function soon(task: () => void): () => void {
  const id = window.setTimeout(task);
  return () => window.clearTimeout(id);
}

/**
 * Mounts the renderer the active theme asks for, coloured from the theme's
 * custom properties. Remounts when <html data-theme> changes and when a lost
 * WebGL context is restored.
 */
export function mountScene(
  canvas: HTMLCanvasElement,
  select: (theme: ThemeDefinition) => RendererFactory,
  hooks: MountHooks = {},
): SceneController {
  const root = document.documentElement;
  let renderer: SceneRenderer | null = null;
  let pending: SceneRenderer | null = null;
  let cancelIdle: (() => void) | null = null;
  let lost = false;
  let giveUp: number | undefined;

  const mount = () => {
    cancelIdle = null;
    if (lost) return; // the restore listener remounts
    const next = select(resolveTheme(root.dataset.theme))();
    pending = next;
    next
      .mount(canvas, { ...hooks.options, palette: readScenePalette(canvas) })
      .catch((error: unknown) => {
        console.error("[webgl] mount failed", error);
        return false;
      })
      .then((ok) => {
        if (pending !== next) return; // unmounted meanwhile, and already disposed
        pending = null;
        if (ok) renderer = next;
        else next.dispose();
        // The context can read as lost before its loss event is delivered.
        hooks.onStatus?.(ok ? "on" : lost || isCanvasContextLost(canvas, hooks.attributes) ? "lost" : "off", renderer);
      });
  };
  const scheduleMount = () => {
    cancelIdle?.();
    // A page that is being navigated to (a transition is under way, and the curtain waits for this scene) mounts at once:
    // idle time would come after the assemble has started.
    cancelIdle = root.dataset.transition ? soon(mount) : whenIdle(mount);
  };
  const unmount = () => {
    cancelIdle?.();
    cancelIdle = null;
    pending?.dispose();
    pending = null;
    renderer?.dispose();
    renderer = null;
  };

  // The controller owns context loss for its whole lifetime, so a loss during the
  // idle window or an in-flight link is still restorable and still remounts.
  const onContextLost = (event: Event) => {
    event.preventDefault(); // without this the browser never restores the context
    lost = true;
    unmount();
    hooks.onStatus?.("lost", null);
    window.clearTimeout(giveUp);
    giveUp = window.setTimeout(() => hooks.onStatus?.("off", null), RESTORE_TIMEOUT_MS);
  };
  const onContextRestored = () => {
    window.clearTimeout(giveUp);
    lost = false;
    unmount();
    scheduleMount();
  };
  canvas.addEventListener("webglcontextlost", onContextLost);
  canvas.addEventListener("webglcontextrestored", onContextRestored);

  scheduleMount();
  const themeObserver = new MutationObserver(() => {
    unmount();
    scheduleMount();
  });
  themeObserver.observe(root, { attributes: true, attributeFilter: ["data-theme"] });

  return {
    renderer: () => renderer,
    dispose() {
      window.clearTimeout(giveUp);
      themeObserver.disconnect();
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      unmount();
      // Final: give the context back if the canvas is leaving the page (not when StrictMode re-runs the effect on it).
      queueMicrotask(() => {
        if (!canvas.isConnected) releaseContext(canvas);
      });
    },
  };
}
