import { describe, expect, it } from "vitest";
import { formatReceipt } from "./formatReceipt";

const t = (tier: string, why: string) => [
  { name: "tier", description: tier },
  { name: "why", description: why },
];

describe("formatReceipt", () => {
  it("names the tier, the reason and the browser", () => {
    expect(formatReceipt({ timing: t("hic", "client-hints"), htmlTier: "hic", run: "hic", major: 158 })).toBe(
      "Served the html-in-canvas version · static · chosen on the server from Sec-CH-UA Chrome 158 · 0 KB of fallback code",
    );
  });
  it("explains a pinned tier", () => {
    expect(formatReceipt({ timing: t("css", "query"), htmlTier: "css", run: "css" })).toContain("Served the CSS version · static · chosen on the server from ?tier=");
  });
  it("falls back to data-tier when serverTiming is empty", () => {
    expect(formatReceipt({ timing: [], htmlTier: "overlay" })).toBe("Served the overlay version · static · chosen on the server · 0 KB of fallback code");
  });
  it("reflects a downward correction", () => {
    expect(formatReceipt({ timing: t("hic", "client-hints"), htmlTier: "hic", run: "overlay", major: 150 })).toContain(
      "corrected in your browser to the overlay version",
    );
  });
  it("returns null for an unknown tier", () => {
    expect(formatReceipt({ timing: [], htmlTier: "nope" })).toBeNull();
  });
});
