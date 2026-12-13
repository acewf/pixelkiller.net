import { isTier, type Tier } from "@/lib/tier";

/** Reader-facing tier names, as the Practices copy uses them. */
export const TIER_NAME: Record<Tier, string> = { hic: "html-in-canvas", overlay: "overlay", css: "css" };

type Timing = { name: string; description: string };

function reason(why: string | undefined, major: number | null): string {
  switch (why) {
    case "query":
      return "chosen on the server from ?tier= in the address";
    case "cookie":
      return "chosen on the server from your saved choice";
    case "client-hints":
      return major ? `chosen on the server from Sec-CH-UA Chrome ${major}` : "chosen on the server from Sec-CH-UA";
    case "ua":
      return "chosen on the server from the User-Agent";
    case "crawler":
      return "chosen on the server for a crawler";
    case "save-data":
      return "chosen on the server because Save-Data is on";
    case "default":
      return "chosen on the server by default";
    default:
      return "chosen on the server";
  }
}

/**
 * The receipt line. `timing` is the navigation's serverTiming; `htmlTier` is <html data-tier>,
 * the fallback when serverTiming is empty. `run` is the tier the browser actually runs: when it is
 * lower than the served one, the probe corrected the server's guess.
 */
export function formatReceipt(input: { timing: readonly Timing[]; htmlTier: string | undefined; run?: string; major?: number | null }): string | null {
  const { timing, htmlTier, run, major = null } = input;
  const fromTiming = timing.find((t) => t.name === "tier")?.description;
  const served = isTier(fromTiming) ? fromTiming : isTier(htmlTier) ? htmlTier : null;
  if (!served) return null;
  const why = timing.find((t) => t.name === "why")?.description;
  const corrected = isTier(run) && run !== served ? run : null;
  const parts = [`Served as ${TIER_NAME[served]}`, "static", reason(why, major)];
  if (corrected) parts.push(`corrected in your browser to ${TIER_NAME[corrected]}`);
  parts.push("0 KB of fallback code");
  return parts.join(" · ");
}
