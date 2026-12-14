import { isTier, RANK, readTierCookie, type Tier } from "../../lib/tier";

/**
 * Whether the probe may write pk-tier. Lower findings are about capability and
 * safety, so they are remembered, except for a plain one-off `?tier=` (no
 * `remember`), which must leave no cookie. Higher findings are only a better
 * guess: they never overwrite a tier the visitor, a cookie or Save-Data pinned.
 *
 * `why` is the server's reason from Server-Timing. It is "unknown" when the header is missing:
 * a proxy stripped it, or the browser has no `serverTiming` on navigation entries. The URL
 * (`?tier=`) and the cookie are therefore checked as well, and they alone decide in that case.
 */
export function shouldRemember(input: {
  served: Tier;
  detected: Tier;
  why: string;
  search: string;
  cookie: string;
}): boolean {
  const { served, detected, why, search, cookie } = input;
  if (detected === served) return false;
  const params = new URLSearchParams(search);
  const query = why === "query" || isTier(params.get("tier"));
  if (query && !params.has("remember")) return false;
  const stored = readTierCookie(
    cookie
      .split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith("pk-tier="))
      ?.slice("pk-tier=".length),
  );
  // Save-Data pins css on the server whatever the cookie says, so a better tier is not the next request's either.
  const pinned = query || why === "cookie" || why === "save-data" || stored?.tier === served;
  return RANK[detected] < RANK[served] || !pinned;
}
