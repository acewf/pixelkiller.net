/**
 * Owns the one overlay stage (the curtain canvas) for the tiers that draw it. A client navigation
 * replaces the layout's subtree, so a tier enhancer unmounts and mounts again around every route
 * change; the stage must outlive that, because the curtain is closed over the page while it happens.
 * Each enhancer holds the stage and releases it on unmount; the stage is torn down only once nobody
 * has held it for `settleCap` ms.
 *
 * No tier marker lives here: the tier's own stage module (stages/<tier>.ts) calls it.
 */
import { kill } from "@/motion/tokens";
import type { OverlayStage } from "@/webgl/core/overlayStage";
import { registerCurtain } from "./transition";

let stage: OverlayStage | null = null;
let loading = false;
let holds = 0;
let teardown = 0;

/** Starts (or keeps) the overlay stage. Returns the release. */
export function holdCurtain(): () => void {
  holds++;
  window.clearTimeout(teardown);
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
    teardown = window.setTimeout(() => {
      registerCurtain(null);
      stage?.dispose();
      stage = null;
    }, kill.settleCap);
  };
}
