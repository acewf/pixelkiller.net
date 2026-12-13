/**
 * Render-tier selection. Pure: no Next imports, so a CDN worker could run the
 * same function later. Order of precedence:
 *   ?tier= > valid pk-tier cookie > Sec-CH-UA Chromium major > User-Agent
 *   > Save-Data > default.
 */

export const TIERS = ["hic", "overlay", "css"] as const;
export type Tier = (typeof TIERS)[number];
/** Capability order: a higher rank can run everything a lower one can. */
export const RANK: Record<Tier, number> = { css: 0, overlay: 1, hic: 2 };

/** First Chromium major that ships html-in-canvas. */
export const HIC_MIN_CHROMIUM = 157;
export const DETECT_VERSION = "v1";
export const TIER_COOKIE = "pk-tier";

export type TierReason = "query" | "cookie" | "client-hints" | "ua" | "crawler" | "save-data" | "default";

export type TierChoice = { tier: Tier; reason: TierReason; remember: boolean };

export function isTier(value: unknown): value is Tier {
  return typeof value === "string" && (TIERS as readonly string[]).includes(value);
}

/** Chromium major from a Sec-CH-UA header, or null when absent or not Chromium. */
export function parseChUa(header: string | null | undefined): number | null {
  if (!header) return null;
  for (const m of header.matchAll(/"([^"]*)"\s*;\s*v="(\d{1,4})"/g)) {
    if (m[1] === "Chromium") return Number(m[2]);
  }
  return null;
}

// Lighthouse is deliberately absent: it should measure the tier a real browser gets.
const CRAWLER = /bot|crawl|spider|slurp|facebookexternalhit|embedly/i;

/** UA-only fallback for browsers that send no client hints (Safari, Firefox, iOS Chrome, bots). */
export function parseUa(ua: string | null | undefined): Tier | "crawler" | null {
  if (!ua) return null;
  if (CRAWLER.test(ua)) return "crawler";
  if (/CriOS|EdgiOS|FxiOS|Firefox|Safari/i.test(ua)) return "overlay";
  return null;
}

// Built from TIERS and DETECT_VERSION so the writer and the reader cannot drift apart.
const COOKIE_PATTERN = new RegExp(`^(${TIERS.join("|")})\\.${DETECT_VERSION}\\.c(\\d{1,4})$`);

/** Cookie value `<tier>.v1.c<major>`; null unless tier and version are valid. */
export function readTierCookie(value: string | null | undefined): { tier: Tier; major: number } | null {
  if (!value) return null;
  const m = COOKIE_PATTERN.exec(value);
  return m ? { tier: m[1] as Tier, major: Number(m[2]) } : null;
}

export function formatTierCookie(tier: Tier, major: number): string {
  return `${tier}.${DETECT_VERSION}.c${major}`;
}

type HeaderSource = { get(name: string): string | null };
type CookieSource = { get(name: string): { value: string } | undefined };

export function chooseTier(input: {
  headers: HeaderSource;
  cookies: CookieSource;
  searchParams: URLSearchParams;
}): TierChoice {
  const { headers, cookies, searchParams } = input;

  const forced = searchParams.get("tier");
  if (isTier(forced)) return { tier: forced, reason: "query", remember: searchParams.has("remember") };

  // Save-Data demotes every tier except an explicit ?tier=, even a remembered one.
  if (headers.get("save-data")?.toLowerCase() === "on") return { tier: "css", reason: "save-data", remember: false };

  const major = parseChUa(headers.get("sec-ch-ua"));

  const cookie = readTierCookie(cookies.get(TIER_COOKIE)?.value);
  // Chromium majors move: a cookie written under another major is stale. Without
  // hints the major is 0, which is what the client writes for non-Chromium.
  if (cookie && cookie.major === (major ?? 0)) return { tier: cookie.tier, reason: "cookie", remember: false };

  // Crawlers can carry Chromium hints or a Chrome UA, so test them before either.
  const ua = parseUa(headers.get("user-agent"));
  if (ua === "crawler") return { tier: "css", reason: "crawler", remember: false };

  if (major !== null) {
    return { tier: major >= HIC_MIN_CHROMIUM ? "hic" : "overlay", reason: "client-hints", remember: false };
  }

  if (ua) return { tier: ua, reason: "ua", remember: false };

  return { tier: "overlay", reason: "default", remember: false };
}
