import { holdCurtain } from "@/components/nav/curtain";

/**
 * The hic tier's module, loaded only by pages that run it. The literal below is
 * the chunk-isolation marker: it must appear in no other tier's downloads.
 * Until the html-in-canvas stage (webgl/core/htmlStage.ts, #18) lands, this tier plays
 * the overlay stage's curtain; the textured kill replaces it.
 */
export function activate(): () => void {
  performance.mark("pk-tier-module:hic");
  document.documentElement.dataset.enhancer = "hic";
  const release = holdCurtain();
  return () => {
    release();
    delete document.documentElement.dataset.enhancer;
  };
}
