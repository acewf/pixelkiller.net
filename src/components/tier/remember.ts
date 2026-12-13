import { isTier, readTierCookie, type Tier } from "../../lib/tier";

const RANK: Record<Tier, number> = { css: 0, overlay: 1, hic: 2 };

/**
 * Whether the probe may write pk-tier. Lower findings are about capability and
 * safety, so they are remembered, except for a plain one-off `?tier=` (no
 * `remember`), which must leave no cookie. Higher findings are only a better
 * guess: they never overwrite a tier the visitor or a cookie pinned.
 *
 * `why` is the server's reason from Server-Timing; it is "unknown" when the header is
 * missing (a proxy stripped it), so the URL and the cookie are checked as well.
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
  const pinned = query || why === "cookie" || stored?.tier === served;
  return RANK[detected] < RANK[served] || !pinned;
}
