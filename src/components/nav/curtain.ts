/**
 * Owns the one curtain stage (the canvas that plays the transition) for the tiers that draw it. A tier
 * enhancer holds the stage while it is mounted and releases it on unmount; React may mount, unmount and
 * mount again in a row (StrictMode in development), so the stage is only built once a hold is still there
 * when the module has loaded, and torn down when the last hold goes.
 *
 * Which stage it is belongs to the tier: the tier's own stage module (stages/<tier>.ts) passes the
 * function that imports and mounts it (the overlay stage, or the html-in-canvas stage), so this file
 * imports neither and carries no tier marker.
 */
import type { CurtainDriver } from "@/webgl/core/overlayStage";
import { curtainMounting, registerCurtain } from "./transition";

/** A mounted stage: the driver the controller plays, and its teardown. */
export interface CurtainStage {
  readonly driver: CurtainDriver;
  dispose(): void;
}

/** Imports and mounts a stage; resolves null when it cannot run (no WebGL2, the shaders failed). */
export type MountCurtain = () => Promise<CurtainStage | null>;

let stage: CurtainStage | null = null;
let loading = false;
let holds = 0;

/** Starts (or keeps) the stage. Returns the release. */
export function holdCurtain(mount: MountCurtain): () => void {
  holds++;
  if (!stage && !loading) {
    loading = true;
    curtainMounting(true); // a navigation asked for meanwhile waits for it (tokens.ts kill.curtainWait)
    void mount()
      .then((mounted) => {
        loading = false;
        if (!mounted) return; // no WebGL2 after all: every transition is a cut
        if (holds === 0) return mounted.dispose();
        stage = mounted;
        registerCurtain(mounted.driver);
      })
      .catch(() => {
        loading = false;
      })
      .finally(() => curtainMounting(false));
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--holds > 0) return;
    registerCurtain(null);
    stage?.dispose();
    stage = null;
  };
}

/** Once the page's scene is up, the curtain waits this long (ms), then for an idle moment. */
const AFTER_SCENE = 2500;
/** The longest wait for the scene's first frame (ms): a page whose scene never draws still gets its curtain. */
const SCENE_CAP = 4000;
const LISTEN = { capture: true, passive: true } as const;

/**
 * `holdCurtain` once the page is up. The stage's chunk, its context and its shaders are long tasks, and GPU work the
 * hero's first frames would queue behind, for a transition nobody can ask for yet. So the hold starts `AFTER_SCENE` ms
 * after the page's scenes have drawn their first frame (`data-drawn` on the cube's and the era stage's canvases, or
 * given up: `data-stage` off or lost), at the next idle moment; or at once on the first sign of intent: a press, a key,
 * a pointer over a transition link. A navigation asked for while it mounts waits for it, up to `kill.curtainWait`
 * (tokens.ts); one asked for before it started, or not up by then, is a cut (transition.ts `modeFor`).
 * Returns the release.
 */
export function holdCurtainAfterScene(mount: MountCurtain): () => void {
  let release: (() => void) | null = null;
  let cancelled = false;
  let timer = 0;
  let idle = 0;
  const stages = [...document.querySelectorAll<HTMLElement>("canvas.pk-stage, canvas.pk-era-stage")];
  const up = () => stages.every((s) => s.dataset.drawn !== undefined || s.dataset.stage === "off" || s.dataset.stage === "lost");
  const watch = new MutationObserver(() => up() && count());
  const stop = () => {
    watch.disconnect();
    window.clearTimeout(timer);
    if (idle && window.cancelIdleCallback) window.cancelIdleCallback(idle);
    removeEventListener("pointerdown", start, LISTEN);
    removeEventListener("keydown", start, LISTEN);
    removeEventListener("pointerover", onOver, LISTEN);
  };
  function start() {
    if (release || cancelled) return;
    stop();
    release = holdCurtain(mount);
  }
  function onOver(event: PointerEvent) {
    if ((event.target as Element | null)?.closest?.("[data-transition-link]")) start();
  }
  let counting = false;
  function count() {
    if (counting) return;
    counting = true;
    watch.disconnect();
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (window.requestIdleCallback) idle = window.requestIdleCallback(start, { timeout: 2000 });
      else start();
    }, AFTER_SCENE);
  }

  addEventListener("pointerdown", start, LISTEN);
  addEventListener("keydown", start, LISTEN);
  addEventListener("pointerover", onOver, LISTEN);
  if (up()) count();
  else {
    for (const s of stages) watch.observe(s, { attributes: true, attributeFilter: ["data-drawn", "data-stage"] });
    timer = window.setTimeout(count, SCENE_CAP);
  }
  return () => {
    cancelled = true;
    stop();
    release?.();
  };
}
