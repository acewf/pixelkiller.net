import { describe, expect, it } from "vitest";
import { chooseTier, formatTierCookie, parseChUa, readTierCookie, TIERS } from "./tier";

const CHROME_158 = '"Chromium";v="158", "Google Chrome";v="158", "Not?A_Brand";v="99"';
const EDGE_158 = '"Chromium";v="158", "Microsoft Edge";v="158", "Not?A_Brand";v="99"';
const BRAVE_160 = '"Not?A_Brand";v="99", "Brave";v="160", "Chromium";v="160"';
const OPERA_157 = '"Chromium";v="157", "Opera";v="120", "Not?A_Brand";v="99"';
const CHROME_150 = '"Chromium";v="150", "Google Chrome";v="150", "Not?A_Brand";v="99"';
const NO_CHROMIUM = '"Foo";v="1", "Not?A_Brand";v="99"';

const SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const FIREFOX = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:130.0) Gecko/20100101 Firefox/130.0";
const CRIOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/158.0 Mobile/15E148 Safari/604.1";
const EDGIOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) EdgiOS/158.0 Mobile/15E148 Safari/605.1.15";
const FXIOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/130.0 Mobile/15E148 Safari/605.1.15";
const GOOGLEBOT = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/158.0.0.0 Safari/537.36";
const BINGBOT = "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)";
const FACEBOOK = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uagent.php)";
const HEADLESS = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/158.0.0.0 Safari/537.36";

type Case = { name: string; headers?: Record<string, string>; cookie?: string; query?: string };

function run({ headers = {}, cookie, query = "" }: Case) {
  const h = new Headers(headers);
  return chooseTier({
    headers: h,
    cookies: { get: (n) => (cookie && n === "pk-tier" ? { value: cookie } : undefined) },
    searchParams: new URLSearchParams(query),
  });
}

const cases: (Case & { tier: string; remember?: boolean; reason?: string })[] = [
  { name: "Chrome 158", headers: { "sec-ch-ua": CHROME_158 }, tier: "hic" },
  { name: "Edge 158", headers: { "sec-ch-ua": EDGE_158 }, tier: "hic" },
  { name: "Brave (brand order differs)", headers: { "sec-ch-ua": BRAVE_160 }, tier: "hic" },
  { name: "Opera, Chromium exactly 157", headers: { "sec-ch-ua": OPERA_157 }, tier: "hic" },
  { name: "Chrome 150", headers: { "sec-ch-ua": CHROME_150 }, tier: "overlay" },
  { name: "Sec-CH-UA without a Chromium brand", headers: { "sec-ch-ua": NO_CHROMIUM }, tier: "overlay" },
  { name: "Safari 18, no hints", headers: { "user-agent": SAFARI }, tier: "overlay" },
  { name: "Firefox", headers: { "user-agent": FIREFOX }, tier: "overlay" },
  { name: "CriOS/158", headers: { "user-agent": CRIOS }, tier: "overlay" },
  { name: "EdgiOS", headers: { "user-agent": EDGIOS }, tier: "overlay" },
  { name: "FxiOS", headers: { "user-agent": FXIOS }, tier: "overlay" },
  { name: "Googlebot", headers: { "user-agent": GOOGLEBOT }, tier: "css", reason: "crawler" },
  { name: "Bingbot", headers: { "user-agent": BINGBOT }, tier: "css" },
  { name: "facebookexternalhit", headers: { "user-agent": FACEBOOK }, tier: "css" },
  { name: "HeadlessChrome/158 with hints", headers: { "user-agent": HEADLESS, "sec-ch-ua": CHROME_158 }, tier: "hic" },
  { name: "Save-Data: on", headers: { "save-data": "on" }, tier: "css", reason: "save-data" },
  { name: "no signals", tier: "overlay", reason: "default" },
  { name: "valid cookie wins over hints", headers: { "sec-ch-ua": CHROME_158 }, cookie: "overlay.v1.c158", tier: "overlay", reason: "cookie" },
  { name: "cookie with a different major is ignored", headers: { "sec-ch-ua": CHROME_158 }, cookie: "overlay.v1.c157", tier: "hic" },
  { name: "cookie with a stale version is ignored", headers: { "sec-ch-ua": CHROME_158 }, cookie: "overlay.v2.c158", tier: "hic" },
  { name: "cookie with an unknown tier is ignored", headers: { "sec-ch-ua": CHROME_158 }, cookie: "bogus.v1.c158", tier: "hic" },
  { name: "?tier=css wins over cookie and hints", headers: { "sec-ch-ua": CHROME_158 }, cookie: "overlay.v1.c158", query: "tier=css", tier: "css", remember: false, reason: "query" },
  { name: "?tier=hic&remember", query: "tier=hic&remember", tier: "hic", remember: true },
  { name: "Save-Data + Chrome 158 hints", headers: { "save-data": "on", "sec-ch-ua": CHROME_158 }, tier: "css", reason: "save-data" },
  { name: "Save-Data + Safari UA", headers: { "save-data": "on", "user-agent": SAFARI }, tier: "css" },
  { name: "Save-Data + valid cookie", headers: { "save-data": "on", "sec-ch-ua": CHROME_158 }, cookie: "overlay.v1.c158", tier: "css" },
  { name: "?tier=hic + Save-Data", headers: { "save-data": "on" }, query: "tier=hic", tier: "hic", reason: "query" },
  { name: "Googlebot UA + Chromium hints", headers: { "user-agent": GOOGLEBOT, "sec-ch-ua": CHROME_158 }, tier: "css", reason: "crawler" },
  { name: "cookie with extra parts is ignored", headers: { "sec-ch-ua": CHROME_158 }, cookie: "overlay.v1.c158.x", tier: "hic" },
  { name: "cookie with oversized major is ignored", headers: { "user-agent": SAFARI }, cookie: "css.v1.c12345", tier: "overlay" },
  { name: "?tier=bogus is ignored", headers: { "sec-ch-ua": CHROME_158 }, query: "tier=bogus", tier: "hic" },
];

describe("chooseTier", () => {
  it.each(cases)("$name", (c) => {
    const result = run(c);
    expect(result.tier).toBe(c.tier);
    expect(result.remember).toBe(c.remember ?? false);
    if (c.reason) expect(result.reason).toBe(c.reason);
    expect(result.reason).not.toBe("");
  });
});

describe("cookie and header helpers", () => {
  it("round-trips the cookie", () => {
    expect(readTierCookie(formatTierCookie("hic", 158))).toEqual({ tier: "hic", major: 158 });
  });
  it("round-trips every tier", () => {
    for (const tier of TIERS) expect(readTierCookie(formatTierCookie(tier, 0))).toEqual({ tier, major: 0 });
  });
  it("does not treat Lighthouse as a crawler", () => {
    const ua = "Mozilla/5.0 (Linux; Android 11) AppleWebKit/537.36 Chrome/158.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse";
    expect(run({ name: "lighthouse", headers: { "user-agent": ua } }).reason).not.toBe("crawler");
  });
  it("rejects malformed cookies", () => {
    for (const v of ["", "hic", "hic.v1", "hic.v1.158", "hic.v1.cx", "hic.v1.c158.x", "hic.v1.c12345", undefined]) expect(readTierCookie(v)).toBeNull();
  });
  it("reads the Chromium major only", () => {
    expect(parseChUa(CHROME_158)).toBe(158);
    expect(parseChUa(NO_CHROMIUM)).toBeNull();
    expect(parseChUa(null)).toBeNull();
  });
});
