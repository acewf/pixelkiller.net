import { NextResponse, type NextRequest } from "next/server";
import { chooseTier, formatTierCookie, isTier, parseChUa, TIER_COOKIE } from "@/lib/tier";

const VARY = "Cookie, Sec-CH-UA, User-Agent, Save-Data";
const COOKIE_MAX_AGE = 15552000; // 180 days

/**
 * Picks the tier on the origin and rewrites to its prerendered build. No I/O.
 * Docs: node_modules/next/dist/docs/app/api-reference/file-conventions/proxy.md
 * (self-hosted `next start` runs proxy in-process; rewrite() keeps the public URL).
 */
export function proxy(request: NextRequest) {
  const { pathname, search, searchParams } = request.nextUrl;

  // Direct tier paths are internal: send them to the public URL. 308 keeps the method.
  const [, first, ...rest] = pathname.split("/");
  if (isTier(first)) {
    const url = new URL(`/${rest.join("/")}${search}`, request.url);
    return NextResponse.redirect(url, 308);
  }

  const { tier, reason, remember } = chooseTier({
    headers: request.headers,
    cookies: request.cookies,
    searchParams,
  });

  // Root maps to /<tier>, not /<tier>/, to avoid a trailing-slash normalisation hop.
  const target = new URL(`/${tier}${pathname === "/" ? "" : pathname}${search}`, request.url);
  const response = NextResponse.rewrite(target);

  // append, not set: Next adds its own Vary (RSC headers) and both must survive.
  response.headers.append("Vary", VARY);
  response.headers.set("Server-Timing", `tier;desc="${tier}", why;desc="${reason}"`);

  // The only cookie write the server does: an explicit ?tier=…&remember.
  if (remember) {
    response.cookies.set(TIER_COOKIE, formatTierCookie(tier, parseChUa(request.headers.get("sec-ch-ua")) ?? 0), {
      path: "/",
      maxAge: COOKIE_MAX_AGE,
      sameSite: "lax",
      secure: true,
    });
  }
  return response;
}

export const config = {
  matcher: "/((?!api|_next/static|_next/image|og|icon|apple-icon|favicon.ico|robots.txt|sitemap.xml|lab/|.*\\..*).*)",
};
