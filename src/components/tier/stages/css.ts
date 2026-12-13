/**
 * The css tier's module, loaded only by pages that run it. The literal below is
 * the chunk-isolation marker: it must appear in no other tier's downloads.
 * The css tier has no stage: its transitions are CSS. This only marks readiness.
 */
export function activate(): () => void {
  performance.mark("pk-tier-module:css");
  document.documentElement.dataset.enhancer = "css";
  return () => {
    delete document.documentElement.dataset.enhancer;
  };
}
