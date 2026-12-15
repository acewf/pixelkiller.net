import { expect, test, type Page } from "@playwright/test";
import { career } from "../src/content/career";
import { kill } from "../src/motion/tokens";
import { allScripts, collectScripts, MARKER, path, project } from "./helpers";
import { headingIsVisible } from "./occlusion";

/** Opens a project panel; ledger-wallet is not the accent cell, undrd-control is. */
const SLUG = "ledger-wallet";
const project_ = career.projects.find((p) => p.slug === SLUG)!;
const CELL = project_.cell[1] * 9 + project_.cell[2] * 3 + project_.cell[0];
const plan = (page: Page, slug = SLUG) => page.locator(`a[data-plan-cell][href^="/work/${slug}"]`);

/**
 * Budgets, in milliseconds, from the click to the moment input returns (`main` is no longer inert).
 * The kill's total is 1,500 first and 1,100 after, and a timer ends it; the bounds leave room for a click's latency.
 */
const FIRST_MIN = 1300;
const FIRST_MAX = 1800;
const LATER_MAX = 1400;

test.beforeEach(async ({ page }) => {
  await page.route(/umami\.undrd\.app/, (route) => route.abort());
});

type Sample = { t: number; phase: string; surface: string; path: string; inert: boolean };

/** Console and page errors, minus the analytics host. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" && !m.location().url.includes("umami.undrd.app")) errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

/**
 * Loads the home page ready to navigate: no intro, and a sampler that records every change of the
 * transition phase (`html[data-transition]`), the surface that draws it (the curtain canvas or the css
 * wipe) and whether `main` is inert. Waits until the tier's stage has mounted, or the tier has no stage.
 */
async function boot(page: Page, url = "/") {
  await page.addInitScript(() => {
    sessionStorage.setItem("pk-intro", "1");
    const w = window as unknown as { __trace: unknown[]; __pageshow: boolean[] };
    w.__trace = [];
    w.__pageshow = [];
    addEventListener("pageshow", (e) => w.__pageshow.push(e.persisted));
    const t0 = performance.now();
    let last = "";
    const loop = () => {
      const root = document.documentElement;
      if (root) {
        const curtain = document.querySelector<HTMLElement>("canvas.pk-curtain");
        const wipe = document.querySelector<HTMLElement>(".pk-wipe");
        const surface = curtain ? (curtain.dataset.state ?? "") : wipe && !wipe.hidden ? "wipe" : "";
        const sample = {
          t: Math.round(performance.now() - t0),
          phase: root.dataset.transition ?? "-",
          surface,
          path: location.pathname,
          inert: !!(document.querySelector("main") as HTMLElement | null)?.inert,
        };
        const key = `${sample.phase}|${sample.surface}|${sample.path}|${sample.inert}`;
        if (key !== last) {
          last = key;
          w.__trace.push(sample);
        }
      }
      requestAnimationFrame(loop);
    };
    loop();
  });
  await page.goto(path(url));
  // Settled: the css tier's wipe, or the curtain registered (`data-curtain`). Its canvas is in the page a few frames
  // earlier, and a navigation before the curtain is registered is a cut (transition.ts registerCurtain).
  await page.waitForFunction(() => {
    const kind = document.documentElement.dataset.enhancer;
    return kind === "css" || (!!kind && document.documentElement.dataset.curtain === "ready");
  });
  // A page whose tier was corrected navigates as a document until its next load: start from a settled one.
  const mismatch = () =>
    page.evaluate(() => {
      const d = document.documentElement.dataset;
      return !!d.nextTier && d.nextTier !== d.tier;
    });
  if (await mismatch()) {
    await page.reload();
    await page.waitForFunction(() => {
      const kind = document.documentElement.dataset.enhancer;
      return kind === "css" || (!!kind && document.documentElement.dataset.curtain === "ready");
    });
  }
  return enhancer(page);
}

const enhancer = (page: Page) => page.evaluate(() => document.documentElement.dataset.enhancer as "hic" | "overlay" | "css");
/** Two frames, so the sampler has seen the page's latest state. */
const frames = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
const trace = async (page: Page) => {
  await frames(page);
  return page.evaluate(() => (window as unknown as { __trace: Sample[] }).__trace);
};
const flush = async (page: Page) => {
  await frames(page);
  return page.evaluate(() => {
    const w = window as unknown as { __trace: Sample[] };
    const out = w.__trace;
    w.__trace = [];
    return out;
  });
};

/** From the first sample in flight to the first one after it. */
function flightMs(samples: Sample[]): number {
  const start = samples.find((s) => s.phase === "cover" || s.phase === "swap");
  if (!start) return 0;
  const end = samples.find((s) => s.t > start.t && s.phase === "-" && s.surface !== "running" && s.surface !== "closed" && s.surface !== "wipe");
  return end ? end.t - start.t : Infinity;
}

/** From the first sample in flight until `main` stops being inert: how long input was held. */
function inertMs(samples: Sample[]): number {
  const start = samples.find((s) => s.phase === "cover" || s.phase === "swap");
  if (!start) return 0;
  const end = samples.find((s) => s.t > start.t && !s.inert);
  return end ? end.t - start.t : Infinity;
}

const idle = async (page: Page) => {
  await expect(page.locator("html")).not.toHaveAttribute("data-transition", /.+/);
  await expect.poll(() => page.evaluate(() => !(document.querySelector("main") as HTMLElement | null)?.inert)).toBe(true);
};

test.describe("navigation plays the transition", () => {
  test("a plan link kills the page, assembles the panel and lands focus on its heading", async ({ page }) => {
    const errors = watchErrors(page);
    const read = collectScripts(page);
    const kind = await boot(page);

    await plan(page).click();
    await expect(page).toHaveURL(new RegExp(`/work/${SLUG}`));
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);

    const samples = await trace(page);
    const phases = new Set(samples.map((s) => s.phase));
    expect(phases.has("cover")).toBe(true);
    expect(phases.has("open")).toBe(true);
    // Interactive content is inert only while pixels are in flight.
    expect(samples.some((s) => s.phase === "cover" && s.inert)).toBe(true);
    expect(samples[samples.length - 1].inert).toBe(false);

    if (kind === "css") {
      expect(samples.some((s) => s.surface === "wipe")).toBe(true);
      expect(await page.locator("canvas.pk-curtain").count()).toBe(0);
      expect(flightMs(samples)).toBeGreaterThan(400); // the wipe takes dur-4 to arrive
    } else {
      // hic and overlay both draw voxels on the curtain canvas (hic carries the page's pixels: e2e/hic.spec.ts).
      expect(samples.some((s) => s.surface === "running")).toBe(true);
      // The overlay tier closes the curtain, swaps the route, then opens it. The hic stage draws the new page over the
      // shatter, so on a route that arrives in time the curtain is never parked closed (that is the dark gap #18 removed).
      expect(samples.some((s) => s.surface === "closed")).toBe(kind !== "hic");
      expect(flightMs(samples)).toBeGreaterThan(FIRST_MIN);
      expect(inertMs(samples)).toBeLessThan(FIRST_MAX);
      await expect(page.locator("canvas.pk-curtain")).toHaveAttribute("data-state", "idle");
    }

    // Chunk isolation survives the navigation: a tier never loads another tier's module.
    const scripts = await allScripts(read);
    for (const other of ["hic", "overlay"] as const) {
      if (other === kind) continue;
      for (const { url, body } of scripts) expect(body, `${other} marker in ${url}`).not.toContain(MARKER(other));
    }
    expect(errors).toEqual([]);
  });

  test("a Work row opens the same panel", async ({ page }) => {
    const errors = watchErrors(page);
    await boot(page);
    const link = page.locator(`#project-${SLUG}-title a`);
    await link.scrollIntoViewIfNeeded();
    // The row reveals and moves as it enters: click only once it holds still (not under the header either).
    await link.evaluate((el) =>
      Promise.race([
        Promise.all(el.closest("li")!.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))),
        new Promise((r) => setTimeout(r, 2000)),
      ]),
    );
    await link.click();
    await expect(page).toHaveURL(new RegExp(`/work/${SLUG}`));
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await expect(page.locator("h1[data-panel-heading]")).toHaveText(project_.title);
    // Back puts focus on the Work row link that was used, not on the plan view's.
    await idle(page);
    await page.evaluate(() => history.back());
    await expect(link).toBeFocused({ timeout: 8000 });
    expect(errors).toEqual([]);
  });

  test("later transitions are shorter than the first", async ({ page }) => {
    const kind = await boot(page);
    test.skip(kind === "css", "the wipe has one speed");

    await plan(page).click();
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    const firstSamples = await flush(page);
    const first = inertMs(firstSamples);

    await page.evaluate(() => history.back());
    await expect(plan(page)).toBeFocused({ timeout: 8000 });
    await idle(page);
    await flush(page);

    await plan(page).click();
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    const later = inertMs(await flush(page));

    expect(first).toBeGreaterThan(FIRST_MIN);
    expect(first).toBeLessThan(FIRST_MAX);
    expect(later).toBeLessThan(LATER_MAX);
    expect(later).toBeLessThan(first);
  });

  test("the panel route is not covered by any canvas", async ({ page }) => {
    await page.goto(path(`/work/${SLUG}`));
    await expect(page.locator("h1[data-panel-heading]")).toBeVisible();
    await expect.poll(() => headingIsVisible(page)).toBe(true);
  });
});

test.describe("an early tap", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("a plan cell tapped 300 ms after load plays the transition, or cuts by the hold's cap", async ({ page }) => {
    test.skip(project() === "css", "the css tier's wipe needs no stage");
    const errors = watchErrors(page);
    // The tap comes long before the curtain is built (curtain.ts holdCurtainAfterScene): its pointerdown starts the mount, and
    // the click waits for it, up to kill.curtainWait. Recorded: the click, the kill the controller announces when it decides
    // (`pk:kill`, mode "curtain" or "cut"), and every transition phase.
    await page.addInitScript(() => {
      sessionStorage.setItem("pk-intro", "1");
      const log = { click: 0, kill: 0, mode: "", phases: [] as string[] };
      (window as unknown as { __tap: typeof log }).__tap = log;
      addEventListener("click", () => (log.click ||= performance.now()), { capture: true });
      addEventListener("pk:kill", (e) => {
        log.kill ||= performance.now();
        log.mode ||= (e as CustomEvent<{ mode: string }>).detail.mode;
      });
      new MutationObserver(() => log.phases.push(document.documentElement.dataset.transition ?? "-")).observe(document, {
        subtree: true,
        attributes: true,
        attributeFilter: ["data-transition"],
      });
    });
    await page.goto(path("/"));
    // A page whose tier was corrected navigates as a document until its next load (chrome-no-hic): start from a settled one.
    await page.waitForFunction(() => !!document.documentElement.dataset.nextTier);
    if (await page.evaluate(() => document.documentElement.dataset.nextTier !== document.documentElement.dataset.tier)) await page.reload();
    await page.waitForTimeout(300);
    await plan(page).tap();
    await expect(page).toHaveURL(new RegExp(`/work/${SLUG}`));
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    const log = await page.evaluate(() => (window as unknown as { __tap: { click: number; kill: number; mode: string; phases: string[] } }).__tap);
    expect(log.click).toBeGreaterThan(0);
    // The stage came up in the hold and the kill played, or the hold ran out and it was a cut: decided by the cap, plus a frame
    // or two of a busy test browser.
    expect(["curtain", "cut"]).toContain(log.mode);
    expect(log.kill - log.click).toBeLessThan(kill.curtainWait + 150);
    if (log.mode === "curtain") expect(log.phases).toContain("cover");
    expect(errors).toEqual([]);
  });
});

test.describe("Back reassembles and the cell stays hollow", () => {
  test("history back plays the reveal and the killed cell is dead", async ({ page }) => {
    const errors = watchErrors(page);
    const kind = await boot(page);

    await plan(page).click();
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    await flush(page);

    await page.evaluate(() => history.back());
    // Home again: focus returns to the link that opened the project.
    await expect(plan(page)).toBeFocused({ timeout: 8000 });
    await idle(page);
    const back = await flush(page);
    expect(back.some((s) => s.phase === "open")).toBe(true);
    expect(back.some((s) => s.phase === "swap" || s.phase === "cover")).toBe(true);
    expect(back.some((s) => s.path === "/")).toBe(true);

    // The session remembers the kill, the readout counts it, and the page is back where it was.
    expect(await page.evaluate(() => sessionStorage.getItem("pk-killed"))).toBe(JSON.stringify([CELL]));
    await expect(page.locator(".pk-readout", { hasText: /01\s*killed/i })).toBeAttached();
    await expect(plan(page)).toHaveAttribute("data-dead", ""); // the plan view shows it hollow
    expect(kind).toBeTruthy();
    expect(errors).toEqual([]);
  });

  test("a click on a solid cell of the cube kills it; after Back it is wire", async ({ page }) => {
    const errors = watchErrors(page);
    const kind = await boot(page, "/?perf");
    test.skip(kind === "css", "the css tier has no cube to press");
    await page.waitForFunction(() => {
      const scene = (window as unknown as { __pkScene?: { intro: string; cell(i: number): unknown } }).__pkScene;
      return scene?.intro === "done" && !!scene.cell(13);
    });
    const at = await page.evaluate((i) => (window as unknown as { __pkScene: { cell(i: number): { x: number; y: number } } }).__pkScene.cell(i), CELL);
    const size = page.viewportSize()!;
    await page.mouse.move(at.x * size.width, at.y * size.height);
    await expect(page.locator("html")).toHaveAttribute("data-cell-hover", "");
    // Another solid cell may sit in front of the one aimed at: kill whichever the scene says is under the pointer.
    const hot = Number(await page.locator("[data-plan-cell][data-hot]").getAttribute("data-plan-cell"));
    const slug = (await page.locator(`[data-plan-cell="${hot}"]`).getAttribute("href"))!.replace("/work/", "").split("?")[0];
    await page.mouse.down();
    await page.mouse.up();

    await expect(page).toHaveURL(new RegExp(`/work/${slug}`));
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    expect(await page.evaluate(() => sessionStorage.getItem("pk-killed"))).toBe(JSON.stringify([hot]));

    await page.evaluate(() => history.back());
    await expect(page.locator(`[data-plan-cell="${hot}"]`)).toBeFocused({ timeout: 8000 });
    await idle(page);
    // The scene is mounted again; the cell is dead (wire) in it.
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __pkScene?: { killed(): number[] } }).__pkScene?.killed()))
      .toEqual([hot]);
    expect(errors).toEqual([]);
  });
});

/** Home's scroll as the controller saved it when the visitor left (a click may nudge the link into view first). */
const savedScroll = (page: Page) => page.evaluate(() => Math.round(Number(sessionStorage.getItem("pk-home-scroll"))));

test.describe("scroll", () => {
  const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));
  /** Smooth scrolling is on in the page: wait until the position holds still. */
  const still = async (page: Page) => {
    let last = -1;
    await expect
      .poll(async () => {
        const y = await scrollY(page);
        const same = y === last;
        last = y;
        return same;
      })
      .toBe(true);
  };

  test("a panel opened by link, then All work, lands at the top of home", async ({ page }) => {
    await boot(page, `/work/${SLUG}`);
    await page.getByRole("link", { name: "All work" }).click();
    await expect(page.locator("#hero-title")).toBeFocused({ timeout: 8000 });
    await idle(page);
    await page.waitForTimeout(1200); // a smooth scroll from the router would still be running
    expect(await scrollY(page)).toBe(0);
    await expect(page.locator("#hero-title")).toBeInViewport();
  });

  test("home to a panel lands at the top of the panel", async ({ page }) => {
    await boot(page);
    await plan(page).click();
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    await page.waitForTimeout(1200);
    expect(await scrollY(page)).toBe(0);
    await expect(page.locator("h1[data-panel-heading]")).toBeInViewport();
  });

  test("a Work row round trip restores the saved home scroll exactly", async ({ page }) => {
    await boot(page);
    const link = page.locator(`#project-${SLUG}-title a`);
    await link.scrollIntoViewIfNeeded();
    await still(page);
    const saved = await scrollY(page);
    expect(saved).toBeGreaterThan(500);
    await link.evaluate((el) =>
      Promise.race([
        Promise.all(el.closest("li")!.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))),
        new Promise((r) => setTimeout(r, 2000)),
      ]),
    );
    await link.click();
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    const left = await savedScroll(page);
    expect(Math.abs(left - saved)).toBeLessThan(300); // the click may scroll the link clear of the header
    await page.evaluate(() => history.back());
    await expect(link).toBeFocused({ timeout: 8000 });
    await idle(page);
    await page.waitForTimeout(1200);
    expect(await scrollY(page)).toBe(left);
  });
});

test.describe("scroll is put back without a transition", () => {
  const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));
  const rowLink = (page: Page) => page.locator(`#project-${SLUG}-title a`);
  /** Scrolls the Work row into view, lets the smooth scroll and the row's animations settle, and returns the position. */
  async function scrollToRow(page: Page): Promise<number> {
    const link = rowLink(page);
    await link.scrollIntoViewIfNeeded();
    let last = -1;
    await expect
      .poll(async () => {
        const y = await scrollY(page);
        const same = y === last;
        last = y;
        return same;
      })
      .toBe(true);
    await link.evaluate((el) =>
      Promise.race([
        Promise.all(el.closest("li")!.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))),
        new Promise((r) => setTimeout(r, 2000)),
      ]),
    );
    return scrollY(page);
  }
  const settleTop = (page: Page) => page.waitForTimeout(1200);

  test("Back then Forward: the panel is at its top and home at its saved scroll", async ({ page }) => {
    await boot(page);
    expect(await scrollToRow(page)).toBeGreaterThan(500);
    await rowLink(page).click();
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    const saved = await savedScroll(page);
    await page.evaluate(() => history.back());
    await expect(rowLink(page)).toBeFocused({ timeout: 8000 });
    await idle(page);
    await settleTop(page);
    expect(await scrollY(page)).toBe(saved);
    await page.evaluate(() => history.forward());
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    await settleTop(page);
    expect(await scrollY(page)).toBe(0);
  });

  test("a reload of home after a transition keeps the scroll", async ({ page }) => {
    await boot(page);
    await scrollToRow(page);
    await rowLink(page).click();
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    await page.evaluate(() => history.back());
    await expect(rowLink(page)).toBeFocused({ timeout: 8000 });
    await idle(page);
    await settleTop(page);
    // Scroll somewhere else, then reload: the position at the time of leaving is the one that returns.
    await page.evaluate(() => window.scrollBy({ top: 300, behavior: "instant" }));
    const before = await scrollY(page);
    await page.reload();
    await expect(page.locator("#hero-title")).toBeVisible();
    await expect.poll(() => scrollY(page), { timeout: 5000 }).toBe(before);
  });

  test("a document Back (not from the bfcache) restores home's scroll", async ({ page }) => {
    // An unload handler keeps the page out of the back-forward cache, so this is a real reload of home.
    await page.addInitScript(() => addEventListener("unload", () => {}));
    await boot(page);
    const saved = await scrollToRow(page);
    await page.goto(path("/does-not-exist"));
    await page.evaluate(() => history.back());
    await expect(page.locator("#hero-title")).toBeAttached();
    await expect.poll(() => scrollY(page), { timeout: 5000 }).toBe(saved);
  });

  test.describe("reduced motion", () => {
    test.use({ reducedMotion: "reduce" });

    test("a cube press, then a native link, then Back: home is where it was left", async ({ page }) => {
      const kind = await boot(page, "/?perf");
      test.skip(kind === "css", "the css tier has no cube to press");
      await page.waitForFunction(() => {
        const s = (window as unknown as { __pkScene?: { intro: string; cell(i: number): unknown } }).__pkScene;
        return s?.intro === "done" && !!s.cell(13);
      });
      const at = await page.evaluate((i) => (window as unknown as { __pkScene: { cell(i: number): { x: number; y: number } } }).__pkScene.cell(i), CELL);
      const size = page.viewportSize()!;
      await page.mouse.move(at.x * size.width, at.y * size.height);
      await expect(page.locator("html")).toHaveAttribute("data-cell-hover", "");
      await page.mouse.down();
      await page.mouse.up();
      await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
      await page.evaluate(() => history.back());
      await expect(page.locator("#hero-title")).toBeAttached();
      await expect.poll(() => scrollY(page)).toBe(0);

      // Now a plain link from further down the page, and Back.
      await scrollToRow(page);
      await rowLink(page).click();
      await expect(page).toHaveURL(new RegExp(`/work/${SLUG}`));
      await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
      const saved = await savedScroll(page);
      expect(saved).toBeGreaterThan(500);
      await page.evaluate(() => history.back());
      await expect(rowLink(page)).toBeFocused({ timeout: 8000 });
      await expect.poll(() => scrollY(page)).toBe(saved);
    });
  });
});

test.describe("a dead cell", () => {
  test("pressing it reopens its project without counting another kill", async ({ page }) => {
    const errors = watchErrors(page);
    const kind = await boot(page, "/?perf");
    test.skip(kind === "css", "the css tier has no cube to press");
    const scene = () => page.evaluate(() => (window as unknown as { __pkScene?: { killed(): number[] } }).__pkScene?.killed());
    const aim = async (index: number) => {
      await page.waitForFunction((i) => {
        const s = (window as unknown as { __pkScene?: { intro: string; cell(i: number): unknown } }).__pkScene;
        return s?.intro === "done" && !!s.cell(i);
      }, index);
      const at = await page.evaluate((i) => (window as unknown as { __pkScene: { cell(i: number): { x: number; y: number } } }).__pkScene.cell(i), index);
      const size = page.viewportSize()!;
      await page.mouse.move(at.x * size.width, at.y * size.height);
      await expect(page.locator("html")).toHaveAttribute("data-cell-hover", "");
      return Number(await page.locator("[data-plan-cell][data-hot]").getAttribute("data-plan-cell"));
    };

    // Kill a cell, and come back.
    const hot = await aim(CELL);
    const slug = (await page.locator(`[data-plan-cell="${hot}"]`).getAttribute("href"))!.replace("/work/", "").split("?")[0];
    await page.mouse.down();
    await page.mouse.up();
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    await page.evaluate(() => history.back());
    await expect(page.locator(`[data-plan-cell="${hot}"]`)).toBeFocused({ timeout: 8000 });
    await idle(page);
    await expect.poll(scene).toEqual([hot]);
    await flush(page);

    // Press the dead cell: the cursor offers to open it, the same transition plays, nothing new dies.
    expect(await aim(hot)).toBe(hot);
    await expect(page.locator(".pk-cursor__label")).toHaveText(new RegExp(`open\\s*${String(hot).padStart(2, "0")}`, "i"));
    await page.mouse.down();
    await page.mouse.up();
    await expect(page).toHaveURL(new RegExp(`/work/${slug}`));
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    const samples = await flush(page);
    expect(samples.some((x) => x.phase === "cover")).toBe(true);
    expect(await page.evaluate(() => sessionStorage.getItem("pk-killed"))).toBe(JSON.stringify([hot]));
    await expect(page.locator(".pk-readout", { hasText: /01\s*killed/i })).toBeAttached();

    await page.evaluate(() => history.back());
    await expect(page.locator(`[data-plan-cell="${hot}"]`)).toBeFocused({ timeout: 8000 });
    await idle(page);
    await expect.poll(scene).toEqual([hot]); // still wire, still one kill
    expect(errors).toEqual([]);
  });
});

test.describe("css wipe", () => {
  test.skip(() => project() !== "css", "only the css tier wipes");

  test("grows from the click point and shrinks back, with no canvas", async ({ page }) => {
    await boot(page);
    const box = (await plan(page).boundingBox())!;
    const origin = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
    await page.mouse.click(origin.x, origin.y);
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.querySelector(".pk-wipe")!).clipPath))
      .toContain(`at ${origin.x}px ${origin.y}px`);
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    await expect(page.locator(".pk-wipe")).toBeHidden();
    expect(await page.locator("canvas.pk-curtain").count()).toBe(0);
    // The pinned tier survived the navigation.
    await expect(page.locator("html")).toHaveAttribute("data-tier", "css");
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("hic dithers for 400 ms; the other tiers cut", async ({ page }) => {
    const errors = watchErrors(page);
    const kind = await boot(page);
    await plan(page).click();
    await expect(page).toHaveURL(new RegExp(`/work/${SLUG}`));
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    const samples = await trace(page);
    const flew = samples.some((s) => s.phase === "cover" || s.phase === "swap" || s.phase === "open");
    if (kind === "hic") {
      expect(flew).toBe(true);
      expect(flightMs(samples)).toBeLessThan(1200); // 400 ms of dither, the route, and the floor on the opening; not the 1.5 s of a kill
    } else {
      expect(flew).toBe(false);
    }
    expect(errors).toEqual([]);
  });
});

test.describe("failure paths", () => {
  test("a context lost mid-transition falls back to a cut", async ({ page }) => {
    const errors = watchErrors(page);
    const kind = await boot(page);
    test.skip(kind === "css", "no curtain context to lose");
    await plan(page).click();
    await expect(page.locator("html")).toHaveAttribute("data-transition", "cover");
    await page.evaluate(() => {
      const gl = document.querySelector<HTMLCanvasElement>("canvas.pk-curtain")!.getContext("webgl2")!;
      gl.getExtension("WEBGL_lose_context")!.loseContext();
    });
    await expect(page).toHaveURL(new RegExp(`/work/${SLUG}`), { timeout: 4000 });
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 4000 });
    await idle(page);
    await expect(page.locator("canvas.pk-curtain")).toHaveAttribute("data-state", "idle");
    expect(errors).toEqual([]);
  });

  test("resizing mid-transition does not break it", async ({ page }) => {
    const errors = watchErrors(page);
    const kind = await boot(page);
    test.skip(kind === "css", "the wipe is plain CSS");
    await plan(page).click();
    await expect(page.locator("html")).toHaveAttribute("data-transition", "cover");
    await page.setViewportSize({ width: 1000, height: 700 });
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    await expect(page.locator("canvas.pk-curtain")).toHaveAttribute("data-state", "idle");
    const fit = await page.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>("canvas.pk-curtain")!;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      return { width: c.width, expected: Math.round(innerWidth * dpr) };
    });
    expect(fit.width).toBe(fit.expected);
    expect(errors).toEqual([]);
  });

  test("a bfcache restore mid-transition is not left covered or inert", async ({ page }) => {
    const chrome = project().startsWith("chrome") || project() === "css";
    const kind = await boot(page);
    await plan(page).click();
    await expect(page.locator("html")).toHaveAttribute("data-transition", "cover");
    await page.waitForLoadState("networkidle"); // an open request would keep the page out of the cache
    await page.goto(path("/does-not-exist"));
    await page.evaluate(() => history.back());
    // The page comes back where it was left: the hic stage pushes the route while the old page is still shattering, so by now
    // that may be the panel, not home.
    const home = page.locator("#hero-title");
    const panel = page.locator("h1[data-panel-heading]");
    await expect(home.or(panel)).toBeVisible();
    if (chrome) {
      // Chrome restores from the back-forward cache (Playwright disables it by default; see the config).
      await expect.poll(() => page.evaluate(() => (window as unknown as { __pageshow: boolean[] }).__pageshow)).toContain(true);
    }
    await idle(page);
    if (kind !== "css") await expect(page.locator("canvas.pk-curtain")).toHaveAttribute("data-state", "idle");
    // And it works again.
    if (await home.isVisible()) {
      await plan(page).click();
      await expect(page).toHaveURL(new RegExp(`/work/${SLUG}`));
      await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    } else {
      await page.locator("main a[data-transition-link][href='/']").click();
      await expect(home).toBeVisible();
      await idle(page);
    }
  });
});

test.describe("slow routes and tier switches", () => {
  test("a route that is slow to arrive releases input while the curtain waits, and plays once", async ({ page }) => {
    const errors = watchErrors(page);
    // The panel's RSC payload takes 3.5 s: past the settle cap, short of the hard cap.
    await page.route(/\/work\/[^/?]+\?.*_rsc=/, async (route) => {
      await new Promise((r) => setTimeout(r, 3500));
      await route.continue();
    });
    const kind = await boot(page);
    const click = Date.now();
    await plan(page).click();
    await expect(page.locator("html")).toHaveAttribute("data-transition", "wait", { timeout: 5000 });
    expect(Date.now() - click).toBeLessThan(3000);
    // Input is back (not inert) while the curtain stays closed.
    expect(await page.evaluate(() => !(document.querySelector("main") as HTMLElement).inert)).toBe(true);
    if (kind !== "css") await expect(page.locator("canvas.pk-curtain")).toHaveAttribute("data-state", "closed");
    await expect(page).toHaveURL(new RegExp(`/work/${SLUG}`), { timeout: 8000 });
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    const covers = (await trace(page)).filter((s, i, all) => s.phase === "cover" && all[i - 1]?.phase !== "cover");
    expect(covers).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  test("after the server's guess was corrected, navigation is a document load", async ({ page }) => {
    test.skip(project() !== "chrome-no-hic", "only a corrected tier switches");
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-enhancer", "overlay");
    await expect(page.locator("html")).toHaveAttribute("data-tier", "hic");
    await page.evaluate(() => ((window as unknown as { __marker: number }).__marker = 1));
    await plan(page).click();
    await expect(page).toHaveURL(new RegExp(`/work/${SLUG}`));
    await expect(page.locator("html")).toHaveAttribute("data-tier", "overlay");
    expect(await page.evaluate(() => (window as unknown as { __marker?: number }).__marker)).toBeUndefined();
    await expect(page.locator("h1[data-panel-heading]")).toBeVisible();
  });
});
