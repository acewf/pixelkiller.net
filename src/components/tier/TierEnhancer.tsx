import type { Tier } from "@/lib/tier";
import { CssEnhancer } from "./CssEnhancer";
import { HicEnhancer } from "./HicEnhancer";
import { OverlayEnhancer } from "./OverlayEnhancer";

/**
 * Renders exactly one enhancer. The three are tiny wrappers that may share a
 * chunk; the tier's real code (its stage, with the `pk-tier-module:<tier>`
 * marker) sits behind a dynamic import inside each, so a page downloads only
 * its own.
 */
export function TierEnhancer({ tier }: { tier: Tier }) {
  if (tier === "hic") return <HicEnhancer />;
  if (tier === "overlay") return <OverlayEnhancer />;
  return <CssEnhancer />;
}
