import { DETECT_VERSION, TIER_COOKIE, type Tier } from "@/lib/tier";

/** What this browser can really do, whatever the server guessed from headers. */
export function detectTier(): Tier {
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  } catch {
    /* blocked: treated as no WebGL2 */
  }
  if (!gl) return "css";
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  const canvas = HTMLCanvasElement.prototype;
  return "content" in canvas && "requestPaint" in canvas && "texElementSubImage2D" in WebGL2RenderingContext.prototype
    ? "hic"
    : "overlay";
}

/** Writes pk-tier for the next request. The major is the one Sec-CH-UA carries (0 when absent). */
export function rememberTier(tier: Tier): void {
  const major = (navigator as { userAgentData?: { brands: { brand: string; version: string }[] } }).userAgentData?.brands.find(
    (b) => b.brand === "Chromium",
  )?.version;
  document.cookie = `${TIER_COOKIE}=${tier}.${DETECT_VERSION}.c${Number(major) || 0}; Path=/; Max-Age=15552000; SameSite=Lax; Secure`;
}
