import { RANK, type Tier } from "@/lib/tier";
import { dur } from "@/motion/tokens";
import { detectTier, rememberTier } from "./probe";
import { shouldRemember } from "./remember";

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
 *
 * The server's reason comes from Server-Timing. A browser without `serverTiming` on navigation
 * entries (or a proxy that strips the header) yields "unknown"; shouldRemember then falls back to
 * reading the URL and the cookie, so a pinned tier is still respected.
 */
export function settle(served: Tier, stages: Partial<Record<Tier, Stage>>): () => void {
  let stop: (() => void) | undefined;
  let cancelled = false;
  const detected = detectTier();
  const why = serverWhy();

  // See shouldRemember: downward findings are remembered except for a plain one-off ?tier=;
  // upward findings never overwrite a pinned tier.
  const remember = shouldRemember({ served, detected, why, search: location.search, cookie: document.cookie });
  if (remember) rememberTier(detected);
  // The tier the next request will be served: when it differs from this page's, a client navigation
  // would swap the whole root layout, so the transition controller makes it a document navigation.
  document.documentElement.dataset.nextTier = remember ? detected : served;
  const lower = RANK[detected] < RANK[served];

  // Same or higher: this page's own tier. Lower: the tier the browser can really run.
  const run = lower ? detected : served;

  // Tells the cube scene what this browser can run, and which tier will actually run, before it creates a context
  // (its context keeps the drawing buffer only for the hic stage, which copies the cube into its snapshots).
  document.documentElement.dataset.detected = detected;
  document.documentElement.dataset.runTier = run;
  window.dispatchEvent(new Event(DETECTED_EVENT));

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
