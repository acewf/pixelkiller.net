/**
 * The page transition controller: one place that decides how a navigation plays, in every tier.
 *
 * - overlay and hic (until the textured stage lands): the stage registers a curtain driver
 *   (webgl/core/overlayStage). The curtain closes over the real DOM, the route swaps behind it,
 *   and once the new route has painted the curtain falls away.
 * - css: a clip-path wipe from the click point (cssWipe).
 * - reduced motion: hic swaps cells in a short dither, the others cut.
 * - no driver (WebGL lost, the stage still loading) or no enhancer yet: a plain navigation.
 *
 * Interactive content is `inert` only while pixels are in flight, and input returns at the end of
 * the kill's total time (tokens: kill.first for the first transition of a session, kill.later after).
 * This file has no WebGL and no tier marker, so every tier can ship it.
 */
import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { career } from "@/content/career";
import { killCell } from "@/components/chrome/killed";
import { isTier } from "@/lib/tier";
import { dur, kill as killTokens } from "@/motion/tokens";
import type { CurtainDriver, CurtainOptions } from "@/webgl/core/overlayStage";
import { createCssWipe } from "./cssWipe";

const COUNT_KEY = "pk-transitions";
const SCROLL_KEY = "pk-home-scroll";
/** A pointer press this recent is the click that started the navigation. */
const CLICK_WINDOW = 800;
/** Nothing is left behind a curtain or an inert page for longer than this many times the kill's total. */
const WATCHDOG_FACTOR = 3;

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
  /** Plays the transition reversed (Back). */
  back?: boolean;
}

let driver: CurtainDriver | null = null;
let router: AppRouterInstance | null = null;
let active = false;
let wipe: CurtainDriver | null = null;
/** The newest project's cell is the orange one. */
const accentSlug: string | null = career.projects[0]?.slug ?? null;
let lastSlug: string | null = null;
let settle: { path: string; resolve: () => void } | null = null;
let watchdog = 0;
let currentPath = typeof location === "undefined" ? "/" : location.pathname;
let lastPress: { x: number; y: number; at: number } | null = null;

if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", (e) => (lastPress = { x: e.clientX, y: e.clientY, at: performance.now() }), { capture: true, passive: true });
}

/** The overlay stage registers its curtain here (and removes it with null). */
export function registerCurtain(next: CurtainDriver | null): void {
  driver = next;
}

/** The host component hands over the app router. */
export function registerRouter(next: AppRouterInstance | null): void {
  router = next;
}

export const transitionActive = () => active;

/** The cube index (`y * 9 + z * 3 + x`) of a project's cell. */
function cellOf(slug: string | null | undefined): number | null {
  const project = slug ? career.projects.find((p) => p.slug === slug) : null;
  return project ? project.cell[1] * 9 + project.cell[2] * 3 + project.cell[0] : null;
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/**
 * The running enhancer. Switching tiers on a client navigation (a wrongly guessed first page) replaces
 * <html>'s attributes, so the last one a stage announced is kept and used while they are missing.
 */
let lastEnhancer: string | undefined;
const enhancer = () => document.documentElement.dataset.enhancer ?? lastEnhancer;

/** A tier's stage announces itself: `<html data-enhancer>` says it is ready, and the controller remembers it. */
export function setEnhancer(kind: "hic" | "overlay" | "css" | null): void {
  if (kind) {
    lastEnhancer = kind;
    document.documentElement.dataset.enhancer = kind;
  } else {
    delete document.documentElement.dataset.enhancer;
  }
}
const pathOf = (href: string) => new URL(href, location.href).pathname;

/**
 * A page pinned with `?tier=` (a debugging override that sets no cookie) keeps its tier across
 * in-app navigations: the router's next request would otherwise be served by the headers' guess.
 */
function keepTier(href: string): string {
  const pinned = new URLSearchParams(location.search).get("tier");
  if (!isTier(pinned)) return href;
  const url = new URL(href, location.href);
  if (!url.searchParams.has("tier")) url.searchParams.set("tier", pinned);
  return url.pathname + url.search + url.hash;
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

/** The two halves of a transition, in milliseconds: the curtain closing, and the new page opening. */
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
  if (lastPress && performance.now() - lastPress.at < CLICK_WINDOW) return [lastPress.x, lastPress.y];
  const el = document.activeElement;
  const box = el && el !== document.body ? el.getBoundingClientRect() : null;
  if (box && box.width) return [box.left + box.width / 2, box.top + box.height / 2];
  return [window.innerWidth / 2, window.innerHeight / 2];
}

/** Everything the visitor can interact with, but not the decorative layers, the curtain or the live region. */
function interactive(): Element[] {
  return [
    ...document.querySelectorAll(
      "body > :not(script):not(canvas):not(next-route-announcer):not([aria-hidden='true']):not([data-pk-keep])",
    ),
  ];
}

function setInert(on: boolean): void {
  for (const el of interactive()) (el as HTMLElement).inert = on;
}

function flight(phase: "cover" | "swap" | "open" | null): void {
  const root = document.documentElement;
  if (phase) root.dataset.transition = phase;
  else delete root.dataset.transition;
}

function focusHeading(): void {
  const heading = document.querySelector<HTMLElement>("main h1");
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  const live = document.querySelector("[data-pk-live]");
  if (live) live.textContent = document.title;
}

const raf2 = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

/** Waits for the new route to have painted, at most `settleCap` ms. */
function routePainted(path: string): Promise<void> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(done, killTokens.settleCap);
    function done() {
      window.clearTimeout(timer);
      if (settle?.resolve === done) settle = null;
      resolve();
    }
    settle = { path, resolve: done };
  });
}

/** The host calls this once a new route has rendered and painted. */
export function notifyRoute(path: string): void {
  if (settle && settle.path === path) settle.resolve();
}

function saveHomeScroll(): void {
  if (location.pathname !== "/") return;
  try {
    sessionStorage.setItem(SCROLL_KEY, String(window.scrollY));
  } catch {
    /* the page opens at the top */
  }
}

function restoreHomeScroll(): void {
  if (location.pathname !== "/") return;
  try {
    const y = Number(sessionStorage.getItem(SCROLL_KEY));
    if (y > 0) window.scrollTo({ top: y, behavior: "instant" });
  } catch {
    /* the page stays where it is */
  }
}

function driverFor(mode: Mode): CurtainDriver | null {
  if (mode !== "wipe") return driver;
  wipe ??= createCssWipe();
  return wipe;
}

function finish(): void {
  window.clearTimeout(watchdog);
  flight(null);
  setInert(false);
  active = false;
  settle = null;
}

/**
 * Plays a navigation. With `native` (a link's onNavigate) a cut returns false, leaving the
 * navigation to the link; otherwise the router pushes. Returns true when the transition owns it.
 */
export function transition(input: TransitionRequest, { native = false } = {}): boolean {
  const request = { ...input, href: keepTier(input.href) };
  const target = pathOf(request.href);
  if (active) return true; // input is held while pixels fly; a second click is ignored
  if (target === location.pathname) return false;
  const cell = cellOf(request.slug);
  if (cell !== null) killCell(cell);
  const mode = modeFor();
  if (mode === "cut") {
    if (native && request.href === input.href) return false; // the link navigates as it is
    saveHomeScroll();
    router?.push(request.href);
    return true;
  }

  active = true;
  const { coverMs, openMs } = timing(mode);
  const total = coverMs + openMs;
  const dir = request.back ? -1 : 1;
  const accent = request.slug != null && request.slug === accentSlug;
  lastSlug = request.slug ?? null;
  const options: CurtainOptions = { origin: originOf(request), dir, duration: coverMs, accent, dither: mode === "dither" };

  const startedAt = performance.now();
  router?.prefetch(request.href);
  saveHomeScroll();
  flight("cover");
  setInert(true);
  watchdog = window.setTimeout(() => {
    // A curtain that never reports back must not hold the page: cut to the route and clear everything.
    driver?.reset();
    wipe?.reset();
    finish();
    router?.push(request.href);
  }, total * WATCHDOG_FACTOR + killTokens.settleCap);

  void (async () => {
    try {
      const d = driverFor(mode);
      await d?.cover(options); // false (a lost context) means a cut: carry on with the swap
      flight("swap");
      const painted = routePainted(target);
      router?.push(request.href);
      await painted;
      flight("swap"); // a tier switch replaces <html>'s attributes: assert the phase again
      setInert(true); // the swap replaced the page's elements: hold the new ones too
      if (target === "/") restoreHomeScroll();
      flight("open");
      // The total is the promise: what the swap took comes out of the opening, down to a floor.
      const remaining = total - (performance.now() - startedAt);
      await d?.uncover({ ...options, duration: Math.max(remaining, killTokens.openFloor) });
    } finally {
      finish();
      focusHeading();
    }
  })();
  return true;
}

/**
 * The host reports every route it renders. When no transition owns the change (the browser's
 * Back or Forward), the reveal plays.
 */
export function routeChanged(to: string): void {
  const from = currentPath;
  currentPath = to;
  if (from !== to && !active) revealAfterPop(from, to);
}

/**
 * A route changed with no transition running: the browser's Back or Forward. The page has already
 * swapped, so the curtain is shown closed before the next paint and then falls away, reversed when
 * the visitor goes up from a panel to the home page.
 */
function revealAfterPop(from: string, to: string): void {
  if (active) return;
  const mode = modeFor();
  if (mode === "cut") {
    focusHeading();
    return;
  }
  const { coverMs, openMs } = timing(mode);
  const total = coverMs + openMs;
  const dir = from !== "/" && to === "/" ? -1 : 1;
  const options: CurtainOptions = {
    origin: [window.innerWidth / 2, window.innerHeight / 2],
    dir,
    duration: openMs,
    accent: lastSlug != null && lastSlug === accentSlug,
    dither: mode === "dither",
  };
  const d = driverFor(mode);
  if (!d) {
    focusHeading();
    return;
  }
  active = true;
  flight("swap");
  setInert(true);
  d.close(options);
  watchdog = window.setTimeout(() => {
    d.reset();
    finish();
  }, total * WATCHDOG_FACTOR + killTokens.settleCap);
  void (async () => {
    try {
      await raf2();
      if (to === "/") restoreHomeScroll();
      flight("open");
      await d.uncover(options);
    } finally {
      finish();
      focusHeading();
    }
  })();
}

/** Puts everything back after a bfcache restore: a page frozen mid-transition must not stay covered or inert. */
export function resetTransition(): void {
  driver?.reset();
  wipe?.reset();
  finish();
}
