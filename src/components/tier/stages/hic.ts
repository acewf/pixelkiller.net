import { holdCurtainAfterScene } from "@/components/nav/curtain";

/**
 * The hic tier's module, loaded only by pages that run it. The literal below is
 * the chunk-isolation marker: it must appear in no other tier's downloads.
 * It holds the html-in-canvas stage (webgl/core/htmlStage): the curtain canvas whose voxels carry the
 * real page's pixels. The stage and its textured renderer are imported here and nowhere else, so no
 * other tier (and no page corrected down to one) downloads them.
 */
export function activate(): () => void {
  performance.mark("pk-tier-module:hic");
  document.documentElement.dataset.enhancer = "hic";
  const release = holdCurtainAfterScene(() => import("@/webgl/core/htmlStage").then((m) => m.mountHtmlStage()));
  return () => {
    release();
    delete document.documentElement.dataset.enhancer;
  };
}
