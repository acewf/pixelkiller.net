/**
 * The page transition controller: one place that decides how a navigation plays, in every tier.
 *
 * - overlay and hic: the stage registers a curtain driver. The curtain closes over the real DOM, the
 *   route swaps behind it, and once the new route has painted the curtain falls away. The overlay stage
 *   (webgl/core/overlayStage) draws voxels in the killed cell's colour; the hic stage
 *   (webgl/core/htmlStage) draws the real page's pixels as voxels: the page shatters, the new one
 *   assembles. Both play the same CurtainDriver contract, so every guarantee below holds for either.
 * - css: a clip-path wipe from the click point (cssWipe).
 * - reduced motion: hic swaps the page's cells in a short dither, the others cut.
 * - no driver (WebGL lost, the stage still loading) or no enhancer yet: a plain navigation.
 * - a page whose next request would be served another tier (the enhancer corrected the server's
 *   guess): a document navigation, because a client navigation would swap the root layout.
 *
 * A driver that says it `overlaps` (the hic stage) hides the page behind an opaque first frame and reports it
 * (`onHidden`): the route is pushed then, while the shatter still plays, and the new page is drawn over it. A driver
 * that does not covers first and swaps after, as before.
 *
 * Interactive content is `inert` only while pixels are in flight. A transition ends at
 * `startedAt + total` (tokens: kill.first for the first transition of a session, kill.later after):
 * a timer, not the last frame, releases input and moves focus.
 *
 * Every run owns a generation number. `finish`, `resetTransition` and the watchdog bump it, and a run
 * that finds its number stale after any await stops: it can neither push a route nor finish a newer
 * transition. A visitor who navigates during the cover (browser Back) cancels the push; the page then
 * opens on the route they asked for.
 *
 * This file has no WebGL and no tier marker, so every tier can ship it.
 */
import type { useRouter } from "next/navigation";
import { career } from "@/content/career";
import { killCell } from "@/components/chrome/killed";
import { remeasureGround } from "@/components/eras/ground";
import { isTier } from "@/lib/tier";
import { announceKill, leadFor, startBack, type KillDetail } from "@/motion/kill";
import { cssEase, dur, kill as killTokens } from "@/motion/tokens";
import type { CurtainDriver, CurtainOptions } from "@/webgl/core/overlayStage";
import { createCssWipe } from "./cssWipe";

type Router = ReturnType<typeof useRouter>;

const COUNT_KEY = "pk-transitions";
const SCROLL_KEY = "pk-home-scroll";
/** Nothing is left behind a curtain or an inert page for longer than this many times the kill's total. */
const WATCHDOG_FACTOR = 3;
/**
 * With a driver that draws the page itself (hic) the scene's return from a kill (its light, its camera) happens under the
 * canvas, where only the snapshot of the cube is seen: the return runs in this many ms once the home scene mounts, so the
 * snapshot shows the cube settled and nothing jumps when the canvas lets go. (The assemble is what the visitor sees.)
 */
const SETTLED_BACK = 60;
/** Past its deadline an overlapping driver gets this long (ms) to take its last frame off the page before input returns. */
const RELEASE_GRACE = 100;

/** What a navigation asks for. */
export interface TransitionRequest {
  href: string;
  /** Where the effect spreads from (CSS pixels). Defaults to the last click, the focused element, or the centre. */
  origin?: readonly [number, number];
  /**
   * The project the navigation opens. Its cell dies (a project's panel is its cell's content) and
   * tints the curtain: the accent cell is orange, the rest take the ink.
   */
  slug?: string | null;
  /** The kind of link that asked (`data-return`), so focus returns to it after Back. */
  ret?: string;
  /** Plays the transition reversed (Back). */
  back?: boolean;
}

/**
 * `started`: the controller owns the navigation. `native`: nothing to play, let the link navigate.
 * `ignored`: a transition is in flight, the request is dropped.
 */
export type Outcome = "started" | "native" | "ignored";

let driver: CurtainDriver | null = null;
let router: Router | null = null;
let wipe: CurtainDriver | null = null;
/** True from the first frame of a transition to its end. */
let active = false;
/** Bumped whenever a run ends or is cancelled; a run that no longer holds the current number is stale. */
let gen = 0;
/** The route stayed unpainted past `settleCap`: input is released while the curtain waits. */
let slow = false;
/** The page should be inert (a run is in the part of its life where pixels fly). */
let inertWanted = false;
/** The path our own push is heading to; a route change to it is ours, any other is the visitor's. */
let ownPush: string | null = null;
/** A route the visitor navigated to (Back, Forward) while a run was in flight. */
let userNavigated: string | null = null;
/** The newest project's cell is the orange one. */
const accentSlug: string | null = career.projects[0]?.slug ?? null;
/** The project whose panel was opened last: its colour tints a Back, and its link takes focus on return. */
let lastSlug: string | null = null;
/** Which kind of link opened it (`data-return`: the plan view, a Work row), so Back returns to that very link. */
let lastReturn: string | null = null;
/** The wait for a pushed route: `resolve` ends it as arrived, `stop` clears its timers. */
let settle: { path: string; resolve: () => void; stop: () => void } | null = null;
let watchdog = 0;
let endTimer = 0;
let currentPath = typeof location === "undefined" ? "/" : location.pathname;
let lastPress: { x: number; y: number; at: number } | null = null;
/** The elements this controller made inert, so finishing never frees one it did not hold. */
const held = new Set<HTMLElement>();
/** The row and plan square showing the press (`data-pk-press`) until the run ends. */
const pressed = new Set<HTMLElement>();
/** The pressed row's wind-up before the shatter (acknowledgePress), cancelled when the run ends. */
const windUps: Animation[] = [];
/** How far the pressed row draws in before it shatters. */
const PRESS_SCALE = 0.985;

/** When the browser's Back (or Forward) had the stage copy the page it is leaving (`capture`); 0 when it did not. */
let poppedAt = 0;
/** A capture older than this is not the one for the route change that follows. */
const CAPTURE_FRESH = 500;

if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", (e) => (lastPress = { x: e.clientX, y: e.clientY, at: performance.now() }), { capture: true, passive: true });
  // The browser's Back or Forward: the router swaps the page in a later task, so this is the last moment the page that is
  // leaving can be copied. A stage that can (hic) copies it now and shatters it when the route changes (revealAfterPop).
  window.addEventListener("popstate", () => {
    poppedAt = 0;
    if (active || location.pathname === currentPath || modeFor() === "cut") return;
    if (driver?.overlaps && driver.capture?.()) poppedAt = performance.now();
  });
}

/**
 * The overlay stage registers its curtain here (and removes it with null). `<html data-curtain="ready">` says one is
 * registered: from then on a navigation plays the transition (before, it is a cut). The stage's canvas is in the page
 * a few frames before that (its shaders link after it is appended), so readiness is this attribute, not the canvas.
 */
export function registerCurtain(next: CurtainDriver | null): void {
  driver = next;
  const root = typeof document === "undefined" ? null : document.documentElement;
  if (!root) return;
  if (next) root.dataset.curtain = "ready";
  else delete root.dataset.curtain;
}

/**
 * A curtain stage is mounting (curtain.ts reports it). The first sign of intent starts the mount, so a tap's click comes
 * ~100 ms into it: the navigation waits for the stage (`kill.curtainWait`), plays the transition if it is up in time, and
 * is a cut at the cap otherwise. Input is not held meanwhile, and nothing on the page changes.
 */
let mounting = false;
/** The navigation waiting for it: its timer, and what runs it. */
let waiting: { timer: number; run: () => void; input: TransitionRequest } | null = null;

/** curtain.ts reports a stage mounting (true), and its end (false), after registering the driver if it came up. */
export function curtainMounting(on: boolean): void {
  mounting = on;
  if (!on) waiting?.run();
}

/** Drops the navigation waiting for the stage (the visitor went elsewhere, or the page was restored from the bfcache). */
function dropWaiting(): void {
  if (waiting) window.clearTimeout(waiting.timer);
  waiting = null;
}

/** The host component hands over the app router. */
export function registerRouter(next: Router | null): void {
  router = next;
}

export const transitionActive = () => active;

/** The cube index (`y * 9 + z * 3 + x`) of a project's cell. */
function cellOf(slug: string | null | undefined): number | null {
  const project = slug ? career.projects.find((p) => p.slug === slug) : null;
  return project ? project.cell[1] * 9 + project.cell[2] * 3 + project.cell[0] : null;
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const enhancer = () => document.documentElement.dataset.enhancer;
const pathOf = (href: string) => new URL(href, location.href).pathname;

/**
 * A page pinned with `?tier=` (a debugging override that sets no cookie) keeps its tier across
 * in-app navigations: the router's next request would otherwise be served by the headers' guess.
 */
export function keepTier(href: string): string {
  const pinned = new URLSearchParams(location.search).get("tier");
  if (!isTier(pinned)) return href;
  const url = new URL(href, location.href);
  if (!url.searchParams.has("tier")) url.searchParams.set("tier", pinned);
  return url.pathname + url.search + url.hash;
}

/**
 * The enhancer corrected the server's guess (or found a better tier and remembered it), so the next
 * request is served another tier's tree. A client navigation would then replace the root layout, with
 * <html> and every layout component remounted: that one is a document navigation.
 */
function tierWillSwitch(): boolean {
  const { tier, nextTier } = document.documentElement.dataset;
  return !isTier(new URLSearchParams(location.search).get("tier")) && !!tier && !!nextTier && tier !== nextTier;
}

type Mode = "curtain" | "dither" | "wipe" | "cut";

function modeFor(): Mode {
  const tier = enhancer();
  if (!tier) return "cut";
  if (tier === "css") return reducedMotion() ? "cut" : "wipe";
  if (!driver) return "cut";
  if (!reducedMotion()) return "curtain";
  return tier === "hic" ? "dither" : "cut";
}

/**
 * The two halves of a transition, in milliseconds: the curtain closing, and the new page opening. These are the
 * sequential halves; a driver that overlaps them shortens the cover to its shatter (`kill.shatterEnd`) and opens inside the total.
 */
function timing(mode: Mode): { coverMs: number; openMs: number } {
  if (mode === "wipe") return { coverMs: dur[4], openMs: dur[4] * killTokens.wipeExit };
  if (mode === "dither") return { coverMs: killTokens.dither / 2, openMs: killTokens.dither / 2 };
  let count = 0;
  try {
    count = Number(sessionStorage.getItem(COUNT_KEY)) || 0;
    sessionStorage.setItem(COUNT_KEY, String(count + 1));
  } catch {
    /* storage blocked: every kill is the first */
  }
  const total = count === 0 ? killTokens.first : killTokens.later;
  return { coverMs: total * killTokens.coverShare, openMs: total * (1 - killTokens.coverShare) };
}

function originOf(request: TransitionRequest): readonly [number, number] {
  if (request.origin) return request.origin;
  if (lastPress && performance.now() - lastPress.at < killTokens.clickWindow) return [lastPress.x, lastPress.y];
  const el = document.activeElement;
  const box = el && el !== document.body ? el.getBoundingClientRect() : null;
  if (box && box.width) return [box.left + box.width / 2, box.top + box.height / 2];
  return [window.innerWidth / 2, window.innerHeight / 2];
}

/** Everything the visitor can interact with, but not the decorative layers, the curtain or Next's announcer. */
function interactive(): HTMLElement[] {
  return [
    ...document.querySelectorAll<HTMLElement>(
      "body > :not(script):not(canvas):not(next-route-announcer):not([aria-hidden='true']):not([data-pk-keep])",
    ),
  ];
}

/** The transition link the visitor pressed: the one under the last pointer press, or the focused one (a key). */
function pressedLink(): HTMLElement | null {
  const recent = lastPress && performance.now() - lastPress.at < killTokens.clickWindow;
  const at = recent ? document.elementFromPoint(lastPress!.x, lastPress!.y) : document.activeElement;
  return at?.closest<HTMLElement>("a[data-transition-link]") ?? null;
}

/**
 * Acknowledges the press on the next frame, long before the kill has a pixel to show: the pressed link's row (or the
 * link itself) and the project's square in the plan take `data-pk-press` (globals.css: the row inverts to its era's
 * accent, the square drops 6px). With the pixel curtain (`windUp`) the row also draws in, `PRESS_SCALE` over `dur[2]`
 * on `ease.in`, so the shatter is the release of a wind-up and not the end of a still hold; the stage's copy of the page
 * keeps the scale it has reached. `finish` clears both.
 */
function acknowledgePress(slug: string | null | undefined, windUp: boolean): void {
  const link = pressedLink();
  const row = link ? (link.closest<HTMLElement>(".pk-row") ?? link) : null;
  if (row) pressed.add(row);
  if (slug) {
    const cells = document.querySelectorAll<HTMLElement>(`a[data-plan-cell]:is([href="/work/${slug}"], [href^="/work/${slug}?"])`);
    for (const cell of cells) pressed.add(cell);
  }
  for (const el of pressed) el.setAttribute("data-pk-press", "");
  const wound = windUp && row?.animate?.({ scale: ["1", String(PRESS_SCALE)] }, { duration: dur[2], easing: cssEase("in"), fill: "forwards" });
  if (wound) windUps.push(wound);
}

function clearPress(): void {
  for (const el of pressed) el.removeAttribute("data-pk-press");
  pressed.clear();
  for (const a of windUps.splice(0)) a.cancel();
}

/** Makes the page inert, remembering which elements it changed. Safe to call again after a swap. */
function holdInert(): void {
  inertWanted = true;
  for (const el of interactive()) {
    if (el.inert) continue;
    el.inert = true;
    held.add(el);
  }
}

function releaseInert(): void {
  inertWanted = false;
  for (const el of held) el.inert = false;
  held.clear();
}

function flight(phase: "cover" | "swap" | "wait" | "open" | null): void {
  const root = document.documentElement;
  if (phase) root.dataset.transition = phase;
  else delete root.dataset.transition;
}

/**
 * Moves focus where the visitor lands: on the link that opened the project when they come home,
 * otherwise on the page's heading.
 */
function focusLanding(path: string): void {
  const opener =
    path === "/" && lastSlug
      ? (lastReturn && document.querySelector<HTMLElement>(`a[data-return="${lastReturn}"][href^="/work/${lastSlug}"]`)) ||
        document.querySelector<HTMLElement>(`a[href^="/work/${lastSlug}"]`)
      : null;
  const target = opener ?? document.querySelector<HTMLElement>("main h1");
  if (!target) return;
  if (target === opener) target.focus({ preventScroll: true });
  else {
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
  }
}

const raf2 = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

/**
 * Waits for the host to report that `path` has rendered and painted. After `settleCap` the route is
 * slow (`onSlow`); after `hardCap` it resolves false.
 */
function waitForRoute(path: string, onSlow: () => void): Promise<boolean> {
  return new Promise((resolve) => {
    const slowTimer = window.setTimeout(onSlow, killTokens.settleCap);
    const hardTimer = window.setTimeout(() => done(false), killTokens.hardCap);
    const arrive = () => done(true);
    const stop = () => {
      window.clearTimeout(slowTimer);
      window.clearTimeout(hardTimer);
    };
    function done(ok: boolean) {
      stop();
      if (settle?.resolve === arrive) settle = null;
      resolve(ok);
    }
    settle = { path, resolve: arrive, stop };
  });
}

/** The host calls this once a new route has rendered and painted. */
export function notifyRoute(path: string): void {
  remeasureGround(); // the new page has painted: the chrome reads its grounds, not the last page's
  if (settle && settle.path === path) settle.resolve();
}

function saveHomeScroll(): void {
  if (location.pathname !== "/") return;
  // The controller puts the page back where it was on return. Left on "auto", Firefox restores the
  // history entry's scroll as well, from the position we have already set, and ends up twice as far.
  history.scrollRestoration = "manual";
  try {
    sessionStorage.setItem(SCROLL_KEY, String(window.scrollY));
  } catch {
    /* the page opens at the top */
  }
}

/** Scrolls at once, not smoothly, whatever the page's CSS says: `behavior: "instant"` is not honoured everywhere. */
function scrollNow(y: number): void {
  const root = document.documentElement;
  const before = root.style.scrollBehavior;
  root.style.scrollBehavior = "auto";
  window.scrollTo(0, y);
  root.style.scrollBehavior = before;
  remeasureGround();
}

function restoreHomeScroll(): void {
  try {
    const y = Number(sessionStorage.getItem(SCROLL_KEY));
    if (y > 0) scrollNow(y);
  } catch {
    /* the page stays where it is */
  }
}

/**
 * With the browser's own restoration off (see saveHomeScroll), the controller puts every page where it
 * belongs when the route changes without a transition: home where it was left, a panel at its top.
 */
function scrollForLanding(path: string): void {
  if (path === "/") restoreHomeScroll();
  else scrollNow(0);
}

/** Remembers home's scroll as the page goes away (a reload, a document navigation): `pagehide`. */
export function rememberHomeScroll(): void {
  if (location.pathname === "/" && !location.hash) saveHomeScroll();
}

/**
 * A home page that is loading again (reload, or Back and Forward across documents) lost the browser's
 * restoration when the controller turned it off, so it restores the position remembered at `pagehide`.
 */
export function restoreHomeScrollOnLoad(): void {
  if (location.pathname !== "/" || location.hash) return;
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (nav?.type === "reload" || nav?.type === "back_forward") restoreHomeScroll();
}

function driverFor(mode: Mode): CurtainDriver | null {
  if (mode !== "wipe") return driver;
  wipe ??= createCssWipe();
  return wipe;
}

/**
 * The end of the opening: input and focus come back. A driver that overlaps the halves has fitted its assemble inside
 * the deadline, but its last frame can land a frame or two after the timer; input waits for the canvas to let go (a moment
 * at most), so the page is never live under pixels still flying.
 */
function releaseAfter(d: CurtainDriver | null, uncovering: Promise<unknown>, live: () => boolean, release: () => void): void {
  if (!live()) return;
  if (!d?.overlaps) return release();
  let released = false;
  const once = () => {
    if (released || !live()) return;
    released = true;
    release();
  };
  void uncovering.then(once, once);
  window.setTimeout(once, RELEASE_GRACE);
}

/** Ends the run in flight, whoever owns it: clears the phase, frees what it held, and makes its async block stale. */
function finish(): void {
  gen++;
  window.clearTimeout(watchdog);
  window.clearTimeout(endTimer);
  flight(null);
  releaseInert();
  clearPress();
  active = false;
  slow = false;
  settle?.stop();
  settle = null;
  ownPush = null;
  userNavigated = null;
  // The copies of the pages are gone and the page is where it lands (a Back, a bfcache restore): the chrome reads it again.
  remeasureGround();
}

/** Cancels the run in flight and clears the curtain. */
function cancel(): void {
  driver?.reset();
  wipe?.reset();
  finish();
}

/** The absolute URL a document navigation goes to (an absolute string, so the router rules do not apply). */
const absolute = (href: string) => new URL(href, location.href).href;

/** The stage this tier plays is mounting, and nothing else would make this navigation a cut. */
function curtainPending(): boolean {
  const tier = enhancer();
  return mounting && !driver && (tier === "hic" || tier === "overlay") && (!reducedMotion() || tier === "hic") && !tierWillSwitch();
}

/**
 * Plays a navigation. With `native` (a link's onNavigate), a navigation with nothing to play returns
 * `native` and the link does it itself. While the curtain's stage is mounting it waits for it, up to `kill.curtainWait`.
 */
export function transition(input: TransitionRequest, { native = false, wait = true } = {}): Outcome {
  const request = { ...input, href: keepTier(input.href) };
  const target = pathOf(request.href);
  if (active && !slow) return "ignored"; // input is held while pixels fly; a second click is dropped
  if (target === location.pathname) {
    dropWaiting(); // a link on this page, pressed while another waits for the stage: this one is the visitor's choice
    return "native";
  }
  if (waiting) {
    // One navigation already waits for the stage: the newer request takes its place (the visitor changed their mind).
    waiting.input = input;
    return "started";
  }
  if (wait && !active && curtainPending()) {
    const entry = { input, timer: 0, run: () => {} };
    entry.run = () => {
      const next = entry.input;
      dropWaiting();
      transition(next, { wait: false });
    };
    entry.timer = window.setTimeout(entry.run, killTokens.curtainWait);
    waiting = entry;
    return "started";
  }
  if (active) cancel(); // the route is slow and the visitor asked for another: the newer wins

  const cell = cellOf(request.slug);
  const fresh = cell !== null && killCell(cell);
  /** `pk:kill` at t = 0 of a new kill, whatever the tier, with what the scene needs to play along. */
  const announce = (mode: KillDetail["mode"], total: number, lead: number) => {
    if (fresh) announceKill({ cell: cell!, slug: request.slug ?? null, mode, total, lead });
  };
  if (request.slug) {
    lastSlug = request.slug;
    lastReturn = request.ret ?? null;
  }

  if (tierWillSwitch()) {
    announce("cut", 0, 0);
    location.assign(absolute(request.href));
    return "started";
  }
  const mode = modeFor();
  if (mode === "cut") {
    announce("cut", 0, 0);
    saveHomeScroll(); // even for a native link: the entry's own restoration is off from here on
    if (native && request.href === input.href) return "native"; // the link navigates as it is
    router?.push(request.href);
    return "started";
  }

  const mine = ++gen;
  const live = () => gen === mine;
  active = true;
  acknowledgePress(request.slug, mode === "curtain");
  const d = driverFor(mode);
  const { coverMs: sequential, openMs } = timing(mode);
  const total = sequential + openMs;
  /** The new page is drawn over the shatter: the route is pushed during it, and the assemble starts at `assembleAt`. */
  const overlap = mode === "curtain" && !!d?.overlaps;
  const half = overlap ? total * killTokens.shatterEnd : sequential;
  // A new kill from the home page: the page stays live for the first 180 ms of the 1,500, so the flash, the
  // ring and the light dip read before it shatters. The lead comes out of the cover, so the swap, the
  // opening and the end of the transition are where they were.
  const lead = mode === "curtain" && fresh && location.pathname === "/" && !request.back ? Math.min(leadFor(total), Math.round(half / 2)) : 0;
  const coverMs = half - lead;
  announce(mode, mode === "curtain" ? total : 0, lead);
  // Home arrives after a panel (Back): the scene's light and camera return on this clock.
  if (mode === "curtain" && target === "/" && location.pathname !== "/") startBack(overlap ? SETTLED_BACK : total);
  const accent = (request.slug ?? lastSlug) === accentSlug && accentSlug !== null;
  const options: CurtainOptions = {
    origin: originOf(request),
    dir: request.back ? -1 : 1,
    duration: coverMs,
    lead,
    accent,
    dither: mode === "dither",
  };
  const startedAt = performance.now();
  const startPath = location.pathname;
  const hash = new URL(request.href, location.href).hash;

  router?.prefetch(request.href);
  saveHomeScroll();
  flight("cover");
  holdInert();
  watchdog = window.setTimeout(() => {
    // A curtain or a route that never reports back must not hold the page: cut to the route.
    if (!live()) return;
    cancel();
    router?.push(request.href);
  }, total * WATCHDOG_FACTOR + killTokens.hardCap);

  void (async () => {
    try {
      let hide = () => {};
      const hidden = new Promise<void>((resolve) => (hide = resolve));
      // false (a lost context) means a cut: carry on with the swap
      const covered = Promise.resolve(d?.cover(overlap ? { ...options, onHidden: hide } : options)).catch(() => false);
      // An overlapping driver reports the page hidden right after its first frame; the others, when the curtain is closed.
      await (overlap ? Promise.race([hidden, covered]) : covered);
      if (!live()) return;

      let landed = target;
      if (userNavigated !== null || location.pathname !== startPath) {
        // The visitor pressed Back (or Forward) during the cover: their route wins, nothing is pushed.
        landed = location.pathname;
        flight("swap");
        await raf2();
        if (!live()) return;
      } else {
        flight("swap");
        const arrival = waitForRoute(target, () => {
          if (!live()) return;
          // Slow route: the curtain stays closed, but the page is not held hostage.
          slow = true;
          releaseInert();
          flight("wait");
        });
        ownPush = target;
        router?.push(request.href);
        const arrived = await arrival;
        if (!live()) return;
        if (!arrived) {
          location.assign(absolute(request.href)); // gave up on the client router
          return;
        }
        slow = false;
        landed = userNavigated ?? target;
      }

      holdInert(); // the swap replaced the page's elements: hold the new ones too
      if (landed === "/" && !hash) restoreHomeScroll();
      flight("open");
      // The total is the promise: what the swap took comes out of the opening, down to a floor.
      const now = performance.now();
      const duration = Math.max(startedAt + total - now, killTokens.openFloor);
      const uncovering = Promise.resolve(
        d?.uncover({
          ...options,
          dir: landed === "/" && startPath !== "/" ? -1 : options.dir,
          duration,
          deadline: now + duration,
          // Over a shatter that is still playing, the assemble waits for its turn (spec: from 500 ms of 1,500).
          notBefore: overlap ? startedAt + total * killTokens.assembleAt : undefined,
        }),
      );
      endTimer = window.setTimeout(() => {
        releaseAfter(d, uncovering, live, () => {
          finish();
          focusLanding(landed);
        });
      }, duration);
      await uncovering;
    } catch {
      if (live()) {
        cancel();
        router?.push(request.href);
      }
    }
  })();
  return "started";
}

/**
 * The host reports every route it renders (before it paints). A change our own push caused keeps the
 * new page inert; any other change is the visitor's, and plays the reveal when no run is in flight.
 */
export function routeChanged(to: string): void {
  const from = currentPath;
  currentPath = to;
  if (from === to) return;
  dropWaiting(); // the visitor went elsewhere (Back) before the stage was up: that navigation is theirs
  if (active) {
    if (ownPush === null || to !== ownPush) {
      userNavigated = to; // Back or Forward during the run
      settle?.resolve(); // the wait for our route is over: the visitor's route wins
    }
    if (inertWanted) holdInert();
    return;
  }
  revealAfterPop(from, to);
}

/**
 * A route changed with no transition running: the browser's Back or Forward. The page has already
 * swapped, so the curtain is shown closed before the next paint and then falls away, reversed when
 * the visitor goes up from a panel to the home page.
 */
function revealAfterPop(from: string, to: string): void {
  const mode = modeFor();
  const d = mode === "cut" ? null : driverFor(mode);
  if (!d) {
    scrollForLanding(to);
    focusLanding(to);
    return;
  }
  const { coverMs, openMs } = timing(mode);
  // The stage copied the page that left (popstate): it shatters and the new page assembles over it, the whole kill, as a
  // link's Back plays it. Otherwise the closed curtain falls away in the opening half.
  const captured = poppedAt > 0 && performance.now() - poppedAt < CAPTURE_FRESH;
  poppedAt = 0;
  const total = captured ? coverMs + openMs : openMs;
  const startedAt = performance.now();
  const options: CurtainOptions = {
    origin: [window.innerWidth / 2, window.innerHeight / 2],
    dir: from !== "/" && to === "/" ? -1 : 1,
    duration: captured ? (mode === "curtain" ? total * killTokens.shatterEnd : coverMs) : openMs,
    accent: lastSlug != null && lastSlug === accentSlug,
    dither: mode === "dither",
  };
  const notBefore = captured ? startedAt + (mode === "curtain" ? total * killTokens.assembleAt : coverMs) : undefined;
  // The home page is back (browser Back): its environment returns as the page assembles.
  if (mode === "curtain" && from !== "/" && to === "/") {
    if (d.overlaps) startBack(SETTLED_BACK);
    else startBack(openMs * 2, performance.now() - 0.2 * openMs * 2);
  }
  const mine = ++gen;
  const live = () => gen === mine;
  active = true;
  flight("swap");
  holdInert();
  d.close(options);
  watchdog = window.setTimeout(() => {
    if (live()) cancel();
  }, total * WATCHDOG_FACTOR + killTokens.settleCap);
  void (async () => {
    try {
      await raf2();
      if (!live()) return;
      scrollForLanding(to);
      flight("open");
      const now = performance.now();
      const duration = captured ? Math.max(startedAt + total - now, killTokens.openFloor) : openMs;
      const uncovering = Promise.resolve(d.uncover({ ...options, duration, deadline: now + duration, notBefore }));
      endTimer = window.setTimeout(() => {
        releaseAfter(d, uncovering, live, () => {
          finish();
          focusLanding(to);
        });
      }, duration);
      await uncovering;
    } catch {
      if (live()) cancel();
    }
  })();
}

/** Puts everything back after a bfcache restore: a page frozen mid-transition must not stay covered or inert. */
export function resetTransition(): void {
  dropWaiting();
  cancel();
}
