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
import { registerCurtain } from "./transition";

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
      });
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
