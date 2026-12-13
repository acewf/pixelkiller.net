import type { Tier } from "@/lib/tier";
import { dur } from "@/motion/tokens";
import { detectTier, rememberTier } from "./probe";

const RANK: Record<Tier, number> = { css: 0, overlay: 1, hic: 2 };
const SENT_KEY = "pk-render-tier-sent";

/** A tier's module (stages/<tier>.ts): `activate` runs it and returns the cleanup. */
type Stage = () => Promise<{ activate: () => () => void }>;

/**
 * The correction logic every enhancer shares. The server picked `served` from
 * headers; here the browser says what it can really do:
 * - the same: run this tier's own module;
 * - lower: remember it and load the lower tier's module (hic -> overlay -> css);
 * - higher: remember it and keep running this page's own stage. The page is not
 *   switched mid-visit; the next request is.
 * Nothing here touches layout, so a correction cannot shift the page.
 */
export function settle(served: Tier, stages: Partial<Record<Tier, Stage>>): () => void {
  let stop: (() => void) | undefined;
  let cancelled = false;
  const detected = detectTier();

  if (detected !== served) rememberTier(detected);
  // Same or higher: this page's own tier. Lower: the tier the browser can really run.
  const run = RANK[detected] >= RANK[served] ? served : detected;
  void stages[run]?.().then((m) => {
    if (!cancelled) stop = m.activate();
  });
  reportTier(served, detected);

  return () => {
    cancelled = true;
    stop?.();
  };
}

/** The server's reason, from the Server-Timing header of this navigation. */
function serverWhy(): string {
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  return nav?.serverTiming?.find((t) => t.name === "why")?.description ?? "unknown";
}

/**
 * One `render-tier` event per session. Umami loads after interactive, so this
 * retries for about ten seconds; the flag is set only once the event went out.
 */
function reportTier(served: Tier, detected: Tier) {
  try {
    if (sessionStorage.getItem(SENT_KEY)) return;
  } catch {
    return; // storage blocked: skip rather than send on every page
  }
  const data = { served, detected, why: serverWhy(), corrected: served !== detected };
  let tries = 0;
  const attempt = () => {
    if (window.umami) {
      window.umami.track("render-tier", data);
      try {
        sessionStorage.setItem(SENT_KEY, "1");
      } catch {
        /* nothing to do */
      }
    } else if (++tries < 12) {
      window.setTimeout(attempt, dur[5]);
    }
  };
  attempt();
}
