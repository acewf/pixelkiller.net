/**
 * Owns the one overlay stage (the curtain canvas) for the tiers that draw it. A tier enhancer holds
 * the stage while it is mounted and releases it on unmount; React may mount, unmount and mount again
 * in a row (StrictMode in development), so the stage is only built once a hold is still there when the
 * module has loaded, and torn down when the last hold goes.
 *
 * No tier marker lives here: the tier's own stage module (stages/<tier>.ts) calls it.
 */
import type { OverlayStage } from "@/webgl/core/overlayStage";
import { registerCurtain } from "./transition";

let stage: OverlayStage | null = null;
let loading = false;
let holds = 0;

/** Starts (or keeps) the overlay stage. Returns the release. */
export function holdCurtain(): () => void {
  holds++;
  if (!stage && !loading) {
    loading = true;
    void import("@/webgl/core/overlayStage")
      .then(({ mountOverlayStage }) => mountOverlayStage())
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
