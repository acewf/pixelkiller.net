import { setEnhancer } from "@/components/nav/transition";
/**
 * The css tier's module, loaded only by pages that run it. The literal below is
 * the chunk-isolation marker: it must appear in no other tier's downloads.
 * The css tier has no stage: its transitions are CSS. This only marks readiness.
 */
export function activate(): () => void {
  performance.mark("pk-tier-module:css");
  setEnhancer("css");
  return () => {
    setEnhancer(null);
  };
}
