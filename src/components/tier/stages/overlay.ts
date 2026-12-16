import { holdCurtainAfterScene } from "@/components/nav/curtain";

/**
 * The overlay tier's module, loaded only by pages that run it. The literal below is
 * the chunk-isolation marker: it must appear in no other tier's downloads.
 * It holds the overlay stage (webgl/core/overlayStage): the transparent canvas that plays the
 * pixel-kill curtain over the real DOM between pages.
 */
export function activate(): () => void {
  performance.mark("pk-tier-module:overlay");
  document.documentElement.dataset.enhancer = "overlay";
  const release = holdCurtainAfterScene(() => import("@/webgl/core/overlayStage").then((m) => m.mountOverlayStage()));
  return () => {
    release();
    delete document.documentElement.dataset.enhancer;
  };
}
