import type { Tier } from "@/lib/tier";
import { dur } from "@/motion/tokens";
import { detectTier, rememberTier } from "./probe";

const RANK: Record<Tier, number> = { css: 0, overlay: 1, hic: 2 };
const SENT_KEY = "pk-render-tier-sent";
/** Fired on window once <html data-detected> says what the browser can run. */
export const DETECTED_EVENT = "pk-tier-detected";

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
  const why = serverWhy();

  // Lower is about capability and safety: always remembered. Higher is only a better
  // guess, so it never overwrites a tier the visitor or a cookie already pinned, and a
  // plain ?tier= (no &remember) is a one-off that must leave no cookie at all.
  const pinned = why === "query" || why === "cookie";
  const lower = RANK[detected] < RANK[served];
  const oneOff = why === "query" && !new URLSearchParams(location.search).has("remember");
  if (detected !== served && !oneOff && (lower || !pinned)) rememberTier(detected);

  // Tells the cube scene what this browser can run, before it creates a context.
  document.documentElement.dataset.detected = detected;
  window.dispatchEvent(new Event(DETECTED_EVENT));

  // Same or higher: this page's own tier. Lower: the tier the browser can really run.
  const run = lower ? detected : served;
  stages[run]?.()
    .then((m) => {
      if (!cancelled) stop = m.activate();
    })
    .catch(() => {
      /* a failed chunk (offline, a new deploy): the page is complete without an enhancer */
    });
  const stopReport = reportTier(served, detected, why);

  return () => {
    cancelled = true;
    stopReport();
    stop?.();
  };
}

/** The server's reason, from the Server-Timing header of this navigation. */
function serverWhy(): string {
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  return nav?.serverTiming?.find((t) => t.name === "why")?.description ?? "unknown";
}

const sent = () => {
  try {
    return !!sessionStorage.getItem(SENT_KEY);
  } catch {
    return true; // storage blocked: skip rather than send on every page
  }
};

/**
 * One `render-tier` event per session. Umami loads after interactive, so this
 * retries for about ten seconds; the flag is set only once the event went out.
 * Returns the cleanup that stops the retries.
 */
function reportTier(served: Tier, detected: Tier, why: string): () => void {
  const data = { served, detected, why, corrected: served !== detected };
  let tries = 0;
  let timer: number | undefined;
  const attempt = () => {
    if (sent()) return;
    if (window.umami) {
      window.umami.track("render-tier", data);
      try {
        sessionStorage.setItem(SENT_KEY, "1");
      } catch {
        /* nothing to do */
      }
    } else if (++tries < 12) {
      timer = window.setTimeout(attempt, dur[5]);
    }
  };
  attempt();
  return () => window.clearTimeout(timer);
}
