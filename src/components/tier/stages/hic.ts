/**
 * The hic tier's module, loaded only by pages that run it. The literal below is
 * the chunk-isolation marker: it must appear in no other tier's downloads.
 * Stub: #17 puts the html-in-canvas stage (src/webgl/core/htmlStage.ts) behind this module.
 */
export function activate(): () => void {
  performance.mark("pk-tier-module:hic");
  document.documentElement.dataset.enhancer = "hic";
  return () => {
    delete document.documentElement.dataset.enhancer;
  };
}
