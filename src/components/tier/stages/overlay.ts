import { holdCurtain } from "@/components/nav/curtain";
import { setEnhancer } from "@/components/nav/transition";

/**
 * The overlay tier's module, loaded only by pages that run it. The literal below is
 * the chunk-isolation marker: it must appear in no other tier's downloads.
 * It holds the overlay stage (webgl/core/overlayStage): the transparent canvas that plays the
 * pixel-kill curtain over the real DOM between pages.
 */
export function activate(): () => void {
  performance.mark("pk-tier-module:overlay");
  setEnhancer("overlay");
  const release = holdCurtain();
  return () => {
    release();
    setEnhancer(null);
  };
}
