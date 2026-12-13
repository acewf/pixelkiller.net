/**
 * The overlay tier's module, loaded only by pages that run it. The literal below is
 * the chunk-isolation marker: it must appear in no other tier's downloads.
 * Stub: #18 puts the overlay stage (src/webgl/core/overlayStage.ts) behind this module.
 */
export function activate(): () => void {
  performance.mark("pk-tier-module:overlay");
  document.documentElement.dataset.enhancer = "overlay";
  return () => {
    delete document.documentElement.dataset.enhancer;
  };
}
