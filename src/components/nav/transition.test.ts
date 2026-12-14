import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cssEase, dur, kill } from "../../motion/tokens";

/**
 * The controller against fakes: a page of elements, a location, a curtain driver whose promises the test
 * resolves by hand, and a router that records its pushes. Each test loads a fresh copy of the module.
 */
const SLUG = "ledger-wallet";

async function setup() {
  vi.resetModules();
  const loc = { pathname: "/", search: "", hash: "", href: "http://x/" };
  const go = (path: string) => {
    loc.pathname = path;
    loc.href = `http://x${path}`;
  };
  const page = [{ inert: false }, { inert: false }, { inert: false }];
  const root = { dataset: { tier: "overlay", nextTier: "overlay", enhancer: "overlay" } as Record<string, string | undefined> };
  const heading = { tabIndex: 0, focus: vi.fn() };
  /** A Work row with its title link, and the project's square in the plan: the press marks both. */
  const fakeEl = () => {
    const attrs = new Set<string>();
    return { attrs, setAttribute: (n: string) => void attrs.add(n), removeAttribute: (n: string) => void attrs.delete(n) };
  };
  const row = fakeEl();
  const cell = fakeEl();
  const link = {
    closest: (q: string) => (q === ".pk-row" ? row : link),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 20 }),
  };
  const store = new Map<string, string>();
  vi.stubGlobal("location", loc);
  vi.stubGlobal("history", { scrollRestoration: "auto" });
  vi.stubGlobal("document", {
    documentElement: root,
    body: {},
    activeElement: null as unknown,
    querySelectorAll: (q: string) => (q.includes("data-plan-cell") ? (q.includes(SLUG) ? [cell] : []) : page),
    querySelector: (q: string) => (q === "main h1" ? heading : null),
  });
  vi.stubGlobal("sessionStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  const events: { type: string; detail: unknown }[] = [];
  const listeners = new Map<string, () => void>();
  vi.stubGlobal("window", {
    addEventListener: (type: string, f: () => void) => void listeners.set(type, f),
    dispatchEvent: (e: { type: string; detail: unknown }) => events.push({ type: e.type, detail: e.detail }),
    matchMedia: () => ({ matches: false }),
    innerWidth: 1000,
    innerHeight: 800,
    scrollY: 0,
    scrollTo: vi.fn(),
    setTimeout: (f: () => void, ms?: number) => setTimeout(f, ms),
    clearTimeout: (t: number) => clearTimeout(t),
  });
  vi.stubGlobal("requestAnimationFrame", (f: (t: number) => void) => setTimeout(() => f(0), 16));

  const covers: ((ok: boolean) => void)[] = [];
  const uncovers: (() => void)[] = [];
  const driver = {
    overlaps: false,
    cover: vi.fn((_options?: unknown) => new Promise<boolean>((r) => covers.push(r))),
    uncover: vi.fn((_options?: unknown) => new Promise<void>((r) => uncovers.push(r))),
    close: vi.fn(),
    reset: vi.fn(),
    capture: undefined as undefined | (() => boolean),
  };
  const router = { push: vi.fn(), prefetch: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), replace: vi.fn() };

  const ctl = await import("./transition");
  ctl.registerCurtain(driver);
  ctl.registerRouter(router as unknown as Parameters<typeof ctl.registerRouter>[0]);
  /** The host's two reports: the route renders, then it has painted. */
  const render = async (path: string) => {
    go(path);
    ctl.routeChanged(path);
    await vi.advanceTimersByTimeAsync(40);
    ctl.notifyRoute(path);
  };
  const flush = () => vi.advanceTimersByTimeAsync(40);
  const inert = () => page.map((p) => p.inert);
  const assign = vi.fn();
  (loc as unknown as { assign: typeof assign }).assign = assign;
  return { ctl, driver, router, covers, uncovers, render, flush, inert, root, go, page, assign, events, row, cell, link, listeners };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("transition controller", () => {
  it("plays cover, push, uncover and releases input at the total", async () => {
    const t = await setup();
    expect(t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG })).toBe("started");
    expect(t.inert()).toEqual([true, true, true]);
    t.covers[0](true);
    await t.flush();
    expect(t.router.push).toHaveBeenCalledWith(`/work/${SLUG}`);
    await t.render(`/work/${SLUG}`);
    expect(t.driver.uncover).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(kill.first);
    expect(t.ctl.transitionActive()).toBe(false);
    expect(t.inert()).toEqual([false, false, false]);
    expect(t.root.dataset.transition).toBeUndefined();
  });

  it("acknowledges the press at once on the row and the plan square, and clears it when the run ends", async () => {
    const t = await setup();
    (document as unknown as { activeElement: unknown }).activeElement = t.link; // a key press on the row's link
    t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG });
    expect(t.row.attrs.has("data-pk-press")).toBe(true);
    expect(t.cell.attrs.has("data-pk-press")).toBe(true);
    t.covers[0](true);
    await t.flush();
    await t.render(`/work/${SLUG}`);
    await vi.advanceTimersByTimeAsync(kill.first);
    expect(t.row.attrs.has("data-pk-press")).toBe(false);
    expect(t.cell.attrs.has("data-pk-press")).toBe(false);
  });

  it("winds the pressed row up on the motion tokens before the curtain, and lets it go when the run ends", async () => {
    const t = await setup();
    const wound = { cancel: vi.fn() };
    const animate = vi.fn(() => wound);
    Object.assign(t.row, { animate });
    (document as unknown as { activeElement: unknown }).activeElement = t.link;
    t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG });
    expect(animate).toHaveBeenCalledTimes(1);
    const [frames, timing] = animate.mock.calls[0] as unknown as [{ scale: string[] }, KeyframeAnimationOptions];
    expect(frames.scale[0]).toBe("1");
    expect(Number(frames.scale[1])).toBeLessThan(1);
    expect(timing).toMatchObject({ duration: dur[2], easing: cssEase("in"), fill: "forwards" });
    t.covers[0](true);
    await t.flush();
    await t.render(`/work/${SLUG}`);
    await vi.advanceTimersByTimeAsync(kill.first);
    expect(wound.cancel).toHaveBeenCalledTimes(1);
  });

  it("does not wind up under the css tier's wipe", async () => {
    const t = await setup();
    t.root.dataset.enhancer = "css";
    const animate = vi.fn(() => ({ cancel: vi.fn() }));
    Object.assign(t.row, { animate });
    (document as unknown as { activeElement: unknown }).activeElement = t.link;
    t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG });
    expect(t.row.attrs.has("data-pk-press")).toBe(true);
    expect(animate).not.toHaveBeenCalled();
  });

  it("announces a new kill at t = 0 and holds the page live for the lead, out of the cover and not out of the total", async () => {
    const t = await setup();
    t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG });
    const [announced] = t.events.filter((e) => e.type === "pk:kill");
    expect(announced.detail).toMatchObject({ mode: "curtain", total: kill.first, lead: 180, slug: SLUG });
    const options = (t.driver.cover.mock.calls as unknown as unknown[][])[0][0] as { duration: number; lead: number };
    expect(options.lead).toBe(180);
    expect(options.lead + options.duration).toBe(kill.first * kill.coverShare);
    t.covers[0](true);
    await t.flush();
    await t.render(`/work/${SLUG}`);
    await vi.advanceTimersByTimeAsync(kill.first);
    expect(t.ctl.transitionActive()).toBe(false); // input is back at the total, as before
  });

  it("scales the lead with a later kill's total", async () => {
    const t = await setup();
    t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG });
    t.covers[0](true);
    await t.flush();
    await t.render(`/work/${SLUG}`);
    await vi.advanceTimersByTimeAsync(kill.first);
    t.go("/");
    t.events.length = 0;
    t.ctl.transition({ href: "/work/pixelkiller-net", slug: "pixelkiller-net" });
    expect(t.events.find((e) => e.type === "pk:kill")?.detail).toMatchObject({ total: kill.later, lead: 132 });
    expect(((t.driver.cover.mock.calls as unknown as unknown[][])[1][0] as { lead: number }).lead).toBe(132);
  });

  it("reopening a dead cell is not a kill: no event, no lead", async () => {
    const t = await setup();
    t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG });
    t.covers[0](true);
    await t.flush();
    await t.render(`/work/${SLUG}`);
    await vi.advanceTimersByTimeAsync(kill.first);
    t.go("/");
    t.events.length = 0;
    t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG });
    expect(t.events.filter((e) => e.type === "pk:kill")).toEqual([]);
    expect(((t.driver.cover.mock.calls as unknown as unknown[][])[1][0] as { lead: number }).lead).toBe(0);
  });

  it("a second trigger while pixels fly is dropped", async () => {
    const t = await setup();
    expect(t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG })).toBe("started");
    expect(t.ctl.transition({ href: "/work/pixelkiller-net", slug: "pixelkiller-net" })).toBe("ignored");
    expect(t.driver.cover).toHaveBeenCalledTimes(1);
  });

  it("Back during the cover skips the push and opens on the route Back produced", async () => {
    const t = await setup();
    t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG });
    // The visitor presses Back: the router lands on an earlier route while the curtain is still closing.
    t.go("/work/undrd-control");
    t.ctl.routeChanged("/work/undrd-control");
    t.covers[0](true);
    await t.flush();
    expect(t.router.push).not.toHaveBeenCalled();
    expect(t.driver.uncover).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(kill.first);
    expect(t.ctl.transitionActive()).toBe(false);
    expect(t.inert()).toEqual([false, false, false]);
  });

  it("a bfcache reset mid-cover clears everything, and the stale run neither pushes nor uncovers", async () => {
    const t = await setup();
    t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG });
    t.ctl.resetTransition();
    expect(t.driver.reset).toHaveBeenCalled();
    expect(t.ctl.transitionActive()).toBe(false);
    expect(t.inert()).toEqual([false, false, false]);
    expect(t.root.dataset.transition).toBeUndefined();
    t.covers[0](true);
    await t.flush();
    expect(t.router.push).not.toHaveBeenCalled();
    expect(t.driver.uncover).not.toHaveBeenCalled();
    expect(t.inert()).toEqual([false, false, false]);
  });

  it("the watchdog cuts to the route once, and a stale run cannot finish the next transition", async () => {
    const t = await setup();
    t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG });
    await vi.advanceTimersByTimeAsync(kill.first * 3 + kill.hardCap + 10);
    expect(t.driver.reset).toHaveBeenCalled();
    expect(t.router.push).toHaveBeenCalledTimes(1);
    expect(t.ctl.transitionActive()).toBe(false);
    expect(t.inert()).toEqual([false, false, false]);

    // A newer transition starts; the first run's curtain finally reports back.
    expect(t.ctl.transition({ href: "/work/pixelkiller-net", slug: "pixelkiller-net" })).toBe("started");
    expect(t.inert()).toEqual([true, true, true]);
    t.covers[0](true);
    await t.flush();
    expect(t.router.push).toHaveBeenCalledTimes(1); // the stale run pushed nothing
    expect(t.ctl.transitionActive()).toBe(true);
    expect(t.inert()).toEqual([true, true, true]);
  });

  it("a slow route releases input, keeps the curtain, and a newer request wins", async () => {
    const t = await setup();
    t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG });
    t.covers[0](true);
    await t.flush();
    await vi.advanceTimersByTimeAsync(kill.settleCap);
    expect(t.root.dataset.transition).toBe("wait");
    expect(t.inert()).toEqual([false, false, false]);
    expect(t.driver.uncover).not.toHaveBeenCalled();
    expect(t.ctl.transition({ href: "/work/pixelkiller-net", slug: "pixelkiller-net" })).toBe("started");
    expect(t.driver.cover).toHaveBeenCalledTimes(2);
  });

  it("gives up on a route past the hard cap with a document navigation", async () => {
    const t = await setup();
    const assign = vi.fn();
    (globalThis.location as unknown as { assign: typeof assign }).assign = assign;
    t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG });
    t.covers[0](true);
    await t.flush();
    await vi.advanceTimersByTimeAsync(kill.hardCap + 10);
    expect(assign).toHaveBeenCalledWith(`http://x/work/${SLUG}`);
  });

  it("a page whose tier will switch navigates as a document", async () => {
    const t = await setup();
    const assign = vi.fn();
    (globalThis.location as unknown as { assign: typeof assign }).assign = assign;
    t.root.dataset.nextTier = "hic";
    expect(t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG })).toBe("started");
    expect(assign).toHaveBeenCalledWith(`http://x/work/${SLUG}`);
    expect(t.driver.cover).not.toHaveBeenCalled();
  });

  it("Back during the slow-route wait: no assign, and the page opens on Back's route", async () => {
    const t = await setup();
    t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG });
    t.covers[0](true);
    await t.flush();
    await vi.advanceTimersByTimeAsync(kill.settleCap); // slow: the push is still out
    t.go("/work/undrd-control");
    t.ctl.routeChanged("/work/undrd-control"); // the visitor pressed Back
    await t.flush();
    expect(t.driver.uncover).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(kill.hardCap + kill.first);
    expect(t.assign).not.toHaveBeenCalled();
    expect(t.router.push).toHaveBeenCalledTimes(1);
    expect(t.ctl.transitionActive()).toBe(false);
    expect(t.inert()).toEqual([false, false, false]);
  });

  it("a cancelled slow run never assigns at the hard cap", async () => {
    const t = await setup();
    t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG });
    t.covers[0](true);
    await t.flush();
    await vi.advanceTimersByTimeAsync(kill.settleCap);
    t.ctl.resetTransition();
    await vi.advanceTimersByTimeAsync(kill.hardCap + 10);
    expect(t.assign).not.toHaveBeenCalled();
    expect(t.driver.uncover).not.toHaveBeenCalled();
  });

  it("releasing does not free an element that was inert before", async () => {
    const t = await setup();
    t.page[1].inert = true; // a modal's backdrop, say
    t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG });
    expect(t.inert()).toEqual([true, true, true]);
    t.ctl.resetTransition();
    expect(t.inert()).toEqual([false, true, false]);
  });

  it("the timers of a finished run do not touch the next one", async () => {
    const t = await setup();
    t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG });
    t.covers[0](true);
    await t.flush();
    await t.render(`/work/${SLUG}`); // opening: the end timer and the watchdog are both armed
    expect(t.router.push).toHaveBeenCalledTimes(1);
    t.ctl.resetTransition();
    t.router.push.mockClear();
    expect(t.ctl.transition({ href: "/work/pixelkiller-net", slug: "pixelkiller-net" })).toBe("started");
    await vi.advanceTimersByTimeAsync(kill.first + 100); // past the first run's end timer
    expect(t.ctl.transitionActive()).toBe(true); // the second run is still waiting for its curtain
    expect(t.inert()).toEqual([true, true, true]);
    // Past the first run's watchdog too: only the second run's own watchdog may act.
    await vi.advanceTimersByTimeAsync(kill.first * 3 + kill.hardCap + 10);
    expect(t.router.push.mock.calls.map((c) => c[0])).toEqual(["/work/pixelkiller-net"]);
    expect(t.assign).not.toHaveBeenCalled();
  });

  describe("a driver that overlaps the halves (hic)", () => {
    it("the browser's Back has the page copied before the swap, then shatters it and assembles over it, as a link's Back", async () => {
      const t = await setup();
      t.driver.overlaps = true;
      t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG });
      t.covers[0](true);
      await t.flush();
      await t.render(`/work/${SLUG}`);
      await vi.advanceTimersByTimeAsync(kill.first + 200);
      expect(t.ctl.transitionActive()).toBe(false);
      t.driver.capture = vi.fn(() => true);
      t.go("/");
      t.listeners.get("popstate")!(); // before the router swaps the page
      expect(t.driver.capture).toHaveBeenCalledTimes(1);
      const t0 = performance.now();
      t.ctl.routeChanged("/");
      const closed = t.driver.close.mock.calls[0][0] as { duration: number; dir: number };
      expect(closed.dir).toBe(-1);
      expect(closed.duration).toBeCloseTo(kill.later * kill.shatterEnd, 6);
      await t.flush();
      const open = t.driver.uncover.mock.calls[1][0] as { deadline: number; notBefore: number };
      expect(open.deadline).toBeCloseTo(t0 + kill.later, -1);
      expect(open.notBefore).toBeCloseTo(t0 + kill.later * kill.assembleAt, -1);
      await vi.advanceTimersByTimeAsync(kill.later + 200);
      expect(t.ctl.transitionActive()).toBe(false);
    });

    it("the browser's Back with no copy closes the curtain and opens it in the opening half, as before", async () => {
      const t = await setup();
      t.driver.overlaps = true;
      t.go(`/work/${SLUG}`);
      t.ctl.routeChanged(`/work/${SLUG}`); // a page reached without a transition
      await vi.advanceTimersByTimeAsync(kill.first * 2);
      t.go("/");
      t.listeners.get("popstate")!(); // no capture on this driver
      t.ctl.routeChanged("/");
      const closed = t.driver.close.mock.calls.at(-1)![0] as { duration: number };
      expect(closed.duration).toBe(kill.later * (1 - kill.coverShare));
    });

    type Cover = { duration: number; lead: number; onHidden?: () => void };
    type Uncover = { duration: number; deadline?: number; notBefore?: number };
    const cover = (t: Awaited<ReturnType<typeof setup>>, i = 0) => (t.driver.cover.mock.calls[i][0] as Cover);
    const uncover = (t: Awaited<ReturnType<typeof setup>>, i = 0) => (t.driver.uncover.mock.calls[i][0] as Uncover);

    it("shatters until 1,100 of 1,500 ms, and pushes the route as soon as the page is hidden, while the cover still plays", async () => {
      const t = await setup();
      t.driver.overlaps = true;
      t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG });
      const first = cover(t);
      expect(first.lead + first.duration).toBeCloseTo(kill.first * kill.shatterEnd, 6);
      expect(t.router.push).not.toHaveBeenCalled(); // the page is not hidden yet
      first.onHidden?.();
      await t.flush();
      expect(t.router.push).toHaveBeenCalledWith(`/work/${SLUG}`); // the cover promise is still pending
      expect(t.inert()).toEqual([true, true, true]);
    });

    it("opens with an absolute deadline and the earliest start for the assemble, and keeps input until the stage has let go", async () => {
      const t = await setup();
      t.driver.overlaps = true;
      const t0 = performance.now();
      t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG });
      cover(t).onHidden?.();
      await t.flush();
      await t.render(`/work/${SLUG}`);
      const open = uncover(t);
      expect(open.deadline).toBeCloseTo(t0 + kill.first, -1);
      expect(open.notBefore).toBeCloseTo(t0 + kill.first * kill.assembleAt, -1);
      expect(open.duration).toBeCloseTo(open.deadline! - performance.now(), -1);
      // At the deadline the stage's last frame has not left yet: input waits for it (a moment at most).
      await vi.advanceTimersByTimeAsync(kill.first);
      expect(t.ctl.transitionActive()).toBe(true);
      t.uncovers[0]();
      await t.flush();
      expect(t.ctl.transitionActive()).toBe(false);
      expect(t.inert()).toEqual([false, false, false]);
    });

    it("a stage that never lets go is overruled after a moment", async () => {
      const t = await setup();
      t.driver.overlaps = true;
      t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG });
      cover(t).onHidden?.();
      await t.flush();
      await t.render(`/work/${SLUG}`);
      await vi.advanceTimersByTimeAsync(kill.first + 150);
      expect(t.ctl.transitionActive()).toBe(false);
    });

    it("Back after the push (the route is ours to abandon) opens on the route Back produced", async () => {
      const t = await setup();
      t.driver.overlaps = true;
      t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG });
      cover(t).onHidden?.();
      await t.flush();
      t.go("/work/undrd-control");
      t.ctl.routeChanged("/work/undrd-control");
      await t.flush();
      expect(t.driver.uncover).toHaveBeenCalledTimes(1);
      t.uncovers[0]();
      await vi.advanceTimersByTimeAsync(kill.first);
      expect(t.ctl.transitionActive()).toBe(false);
    });

    it("a driver that does not overlap still covers first: the route waits for the curtain", async () => {
      const t = await setup();
      t.ctl.transition({ href: `/work/${SLUG}`, slug: SLUG });
      expect(cover(t).onHidden).toBeUndefined();
      expect(cover(t).lead + cover(t).duration).toBe(kill.first * kill.coverShare);
      await t.flush();
      expect(t.router.push).not.toHaveBeenCalled();
    });
  });
});
