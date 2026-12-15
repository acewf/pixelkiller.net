import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { allScripts, collectScripts, HTML_STAGE, MARKER, project, SAMPLING } from "./helpers";
import { headingIsVisible } from "./occlusion";

/**
 * The html-in-canvas stage (#18): the real page's pixels become the voxels. These run only where the
 * browser has the API (the chrome-hic project); the other projects' chunk checks are in tiers.spec.ts.
 */
test.skip(() => project() !== "chrome-hic", "html-in-canvas is Chrome 157+: the chrome-hic project");

const SLUG = "ledger-wallet";
const plan = (page: Page) => page.locator(`a[data-plan-cell][href^="/work/${SLUG}"]`);
test.beforeEach(async ({ page }) => {
  await page.route(/umami\.undrd\.app/, (route) => route.abort());
});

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
 * Loads a page with no intro and a recorder on the stage's canvas: every value `data-state`, `data-mode` and
 * `data-dir` took, and the attributes of every child the stage ever laid out inside the canvas (the snapshots).
 */
async function boot(page: Page, url = "/", enhancer = "hic") {
  await page.addInitScript(() => {
    sessionStorage.setItem("pk-intro", "1");
    const log = { states: [] as string[], modes: [] as string[], dirs: [] as string[], children: [] as Child[], pushes: [] as [number, string | undefined][], paints: 0, requests: 0 };
    (window as unknown as { __hic: typeof log }).__hic = log;
    // The route is pushed through history.pushState: when, and what the curtain was doing.
    const push = history.pushState.bind(history);
    history.pushState = (...args: Parameters<History["pushState"]>) => {
      log.pushes.push([performance.now(), document.querySelector<HTMLCanvasElement>("canvas.pk-curtain")?.dataset.state]);
      return push(...args);
    };
    addEventListener("pointerdown", () => ((window as unknown as { __down: number }).__down = performance.now()), { capture: true });
    const request = HTMLCanvasElement.prototype.requestPaint;
    if (request) {
      HTMLCanvasElement.prototype.requestPaint = function () {
        log.requests++;
        return request.call(this);
      };
    }
    const watch = () => {
      const canvas = document.querySelector<HTMLCanvasElement>("canvas.pk-curtain");
      if (!canvas) return requestAnimationFrame(watch);
      canvas.addEventListener("paint", () => log.paints++);
      const note = (list: string[], v?: string) => v && list.at(-1) !== v && list.push(v);
      new MutationObserver((records) => {
        for (const r of records) {
          if (r.type === "attributes") {
            note(log.states, canvas.dataset.state);
            note(log.modes, canvas.dataset.mode);
            note(log.dirs, canvas.dataset.dir);
          }
          for (const n of r.addedNodes) {
            const el = n as HTMLElement;
            const sections = [...(el.querySelector("main")?.children ?? [])];
            const real = [...(document.querySelector("main")?.children ?? [])];
            log.children.push({
              drawable: el.hasAttribute("drawable"),
              hidden: el.getAttribute("aria-hidden") === "true",
              inert: el.inert,
              ids: el.querySelectorAll("[id]").length,
              hooks: el.querySelectorAll("[data-panel-heading],[data-plan-cell],[data-transition-link]").length,
              embedded: el.querySelectorAll("iframe, video, audio, embed, object").length,
              named: el.querySelectorAll("[name]:is(form, input, select, textarea, button, fieldset, output)").length,
              kind: (el.firstElementChild?.className ?? "").includes("pk-snap-in") ? "in" : "out",
              sections: sections.map((c) => [c.childElementCount, Math.round(c.getBoundingClientRect().height)]),
              real: real.map((c) => Math.round(c.getBoundingClientRect().height)),
            });
          }
        }
      }).observe(canvas, { attributes: true, childList: true });
    };
    watch();
  });
  await page.goto(url);
  // The curtain registered (`data-curtain`), not merely in the page: its canvas is appended a few frames earlier.
  await page.waitForFunction((kind) => document.documentElement.dataset.enhancer === kind && document.documentElement.dataset.curtain === "ready", enhancer);
}

/** What the recorder notes about each copy of the page the stage lays out inside its canvas. */
type Child = { drawable: boolean; hidden: boolean; inert: boolean; ids: number; hooks: number; embedded: number; named: number; kind: "in" | "out"; sections: number[][]; real: number[] };
type Hic = { states: string[]; modes: string[]; dirs: string[]; children: Child[]; pushes: [number, string | undefined][]; paints: number; requests: number };
const hic = (page: Page) => page.evaluate(() => (window as unknown as { __hic: Hic }).__hic);
const idle = async (page: Page) => {
  await expect(page.locator("html")).not.toHaveAttribute("data-transition", /.+/);
  await expect(page.locator("canvas.pk-curtain")).toHaveAttribute("data-state", "idle");
};

/** Luminance (0..255) of each pixel of a PNG. */
async function lum(png: Buffer) {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = new Float32Array(info.width * info.height);
  for (let i = 0; i < out.length; i++) out[i] = 0.2126 * data[i * 3] + 0.7152 * data[i * 3 + 1] + 0.0722 * data[i * 3 + 2];
  return { lum: out, width: info.width, height: info.height };
}

/**
 * Starts the click's transition with the page's clock paused, so a frame can be looked at: the stage's
 * progress follows `performance.now()`, which only moves when the test runs the clock. Returns once the
 * snapshot is taken (the first frame of the cover).
 */
async function frozenClick(page: Page, lead = 180) {
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
  await plan(page).click();
  // A new kill keeps the page live for its first 180 ms (#23: the flash and the ring read before it shatters);
  // the snapshot is taken after that, so run the clock through it. Without a lead the snapshot waits one frame, so the
  // click paints first (the copy of the page would hold the click's own paint otherwise).
  await page.clock.runFor(lead > 0 ? lead : 40);
  await expect.poll(() => page.locator("canvas.pk-curtain").getAttribute("data-state")).toBe("running");
}
/** Only the stage's canvas stays visible: what is left on screen is what the voxels carry, not the page underneath. */
const canvasOnly = async (page: Page) => {
  const style = await page.addStyleTag({ content: "body > :not(canvas.pk-curtain), .pk-stage { visibility: hidden !important; }" });
  await page.waitForTimeout(250);
  return () => style.evaluate((el) => (el as Element).remove());
};
const runFor = async (page: Page, ms: number) => {
  await page.clock.runFor(ms);
  await page.waitForTimeout(250); // real time: the next paint event draws the frame
};

test.describe("the textured kill", () => {
  test("a mid-kill frame holds the page's own pixels, not the curtain's colour", async ({ page }) => {
    const errors = watchErrors(page);
    await boot(page);
    await page.waitForTimeout(1500);
    await frozenClick(page);
    await runFor(page, 250); // 27% of the 920 ms shatter that follows the 180 ms lead
    const restore = await canvasOnly(page);
    const mid = await lum(await page.screenshot());
    await restore();
    const total = mid.lum.length;
    const bright = mid.lum.reduce((n, v) => n + (v > 190 ? 1 : 0), 0) / total;
    // With the real page hidden, the flat curtain shows nothing brighter than its tinted voxels (about 100 of 255; measured: 0%
    // of the pixels over 190). Here the voxels are the page's white type and grey cube: measured 1.4%.
    expect(bright).toBeGreaterThan(0.004);
    // And the effect is under way: the canvas shows voxels, not the page.
    await expect(page.locator("canvas.pk-curtain")).toHaveAttribute("data-mode", "shatter");
    expect(await page.locator("canvas.pk-curtain").evaluate((c) => c.children.length)).toBe(0);
    expect(errors).toEqual([]);
  });

  test("the first frame is the page: no jump when the canvas takes over, and none when it lets go", async ({ page }) => {
    // The route is pushed as soon as the page is hidden; here it never arrives, so the page under the canvas is the one it hides.
    await page.route((url) => url.searchParams.has("_rsc"), () => {});
    await boot(page);
    await page.waitForTimeout(1500);
    await page.mouse.move(1104, 709); // the pointer where the click will land: the page's parallax already follows it
    await page.waitForTimeout(500);
    await frozenClick(page);
    await runFor(page, 0);
    const shown = await lum(await page.screenshot());
    await page.addStyleTag({ content: "canvas.pk-curtain { visibility: hidden !important; }" });
    await page.waitForTimeout(250);
    const hidden = await lum(await page.screenshot());
    expect(shown.width).toBe(hidden.width);
    let changed = 0;
    let sum = 0;
    for (let i = 0; i < shown.lum.length; i++) {
      const d = Math.abs(shown.lum[i] - hidden.lum[i]);
      sum += d;
      if (d > 48) changed++;
    }
    expect(sum / shown.lum.length).toBeLessThan(3); // mean luminance error, out of 255
    expect(changed / shown.lum.length).toBeLessThan(0.02); // pixels the snapshot got visibly wrong (grey text, the cube's bob)
  });

  test("the stage holds nothing while idle: no children, no paint handler, no frames", async ({ page }) => {
    await boot(page);
    await page.waitForTimeout(1000);
    const before = await hic(page);
    await page.waitForTimeout(1000);
    const after = await hic(page);
    expect(after.paints).toBe(before.paints);
    expect(after.requests).toBe(before.requests);
    const probe = await page.locator("canvas.pk-curtain").evaluate((c: HTMLCanvasElement) => ({ onpaint: c.onpaint, kids: c.children.length, state: c.dataset.state, content: c.getAttribute("content") }));
    expect(probe).toEqual({ onpaint: null, kids: 0, state: "idle", content: "drawable" });
  });

  test("the snapshot is a hidden, inert copy: the real page is never moved and stays live", async ({ page }) => {
    const errors = watchErrors(page);
    await boot(page);
    await page.waitForTimeout(1000);
    await plan(page).click();
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    const log = await hic(page);
    expect(log.children.length).toBeGreaterThanOrEqual(2); // the outgoing and the incoming page
    // And it carries no ids or lookup hooks, so nothing finds the copy instead of the page.
    for (const child of log.children) expect(child).toMatchObject({ drawable: true, hidden: true, inert: true, ids: 0, hooks: 0 });
    expect(await page.locator("canvas.pk-curtain").evaluate((c) => c.children.length)).toBe(0);
    // The page's own nodes are where React put them: main sits directly under <body>, outside any canvas.
    expect(await page.evaluate(() => document.querySelector("main")?.parentElement === document.body)).toBe(true);
    expect(await page.evaluate(() => !!document.querySelector("canvas[content] main"))).toBe(false);
    expect(await page.evaluate(() => performance.getEntriesByName("pk-hic-snapshot").length)).toBeGreaterThanOrEqual(2);
    expect(errors).toEqual([]);
  });
});

test.describe("the overlap (#18)", () => {
  test("the route is pushed during the shatter, and the new page assembles over it: the curtain is never parked closed", async ({ page }) => {
    const errors = watchErrors(page);
    await boot(page);
    await page.waitForTimeout(1000);
    await plan(page).click();
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    const log = await hic(page);
    // `closed` is the curtain waiting with nothing arriving: the dark gap. A route on time never shows it.
    expect(log.states).not.toContain("closed");
    expect(log.pushes).toHaveLength(1);
    const [at, state] = log.pushes[0];
    expect(state).toBe("running"); // pushed while the first frame stands, not after the cover
    const down = await page.evaluate(() => (window as unknown as { __down: number }).__down);
    expect(at - down).toBeLessThan(900); // the shatter lasts until 1,100 ms
    expect(errors).toEqual([]);
  });

  test("the copy is light: sections far below the fold are empty boxes of their height, and media and named controls are not copied", async ({ page }) => {
    await boot(page);
    await page.waitForTimeout(1000);
    await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.setAttribute("data-pk-probe", "");
      probe.style.cssText = "position:fixed;top:8px;left:8px;width:200px;z-index:1;display:flex;gap:4px";
      probe.innerHTML = '<iframe title="x" width="60" height="40"></iframe><video width="60" height="40"></video><input type="radio" name="g" checked><input type="radio" name="g"><select name="s"></select>';
      document.body.append(probe);
    });
    await plan(page).click();
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    const [leaving] = (await hic(page)).children;
    expect(leaving.kind).toBe("out");
    expect(leaving.embedded).toBe(0);
    expect(leaving.named).toBe(0);
    // At the top of the home page, the first viewport holds the hero: everything past it is a bare box of the same height.
    expect(leaving.sections.length).toBeGreaterThan(3);
    expect(leaving.sections.length).toBe(leaving.real.length);
    const boxes = leaving.sections.filter(([kids]) => kids === 0);
    expect(boxes.length).toBeGreaterThanOrEqual(3);
    leaving.sections.forEach(([, height], i) => expect(Math.abs(height - leaving.real[i])).toBeLessThanOrEqual(1));
    expect(leaving.sections[0][0]).toBeGreaterThan(0); // the hero is on screen: copied
  });

  test("the cube's drawing buffer is kept only where the hic stage runs", async ({ page }) => {
    const kept = () => page.locator("canvas.pk-stage").evaluate((c: HTMLCanvasElement) => c.getContext("webgl2")?.getContextAttributes()?.preserveDrawingBuffer);
    await boot(page);
    await expect(page.locator("canvas.pk-stage")).not.toHaveAttribute("data-stage", "pending");
    expect(await kept()).toBe(true);
    // The same browser, served the overlay tier by a pin: nothing snapshots the cube, so nothing pays for the kept buffer.
    await boot(page, "/?tier=overlay", "overlay");
    await expect(page.locator("canvas.pk-stage")).not.toHaveAttribute("data-stage", "pending");
    expect(await kept()).toBe(false);
  });

  test("later kills end by 1.4 s from the click, and the first by 1.9 s", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __down: number; __up: number };
      addEventListener("pointerdown", () => ((w.__down = performance.now()), (w.__up = 0)), { capture: true });
      const watch = () => {
        new MutationObserver(() => {
          const main = document.querySelector("main");
          if (!document.documentElement.dataset.transition && main && !main.inert) w.__up ||= performance.now();
        }).observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ["inert", "data-transition"] });
      };
      document.addEventListener("DOMContentLoaded", watch);
    });
    await boot(page);
    await page.waitForTimeout(1500);
    const took = async (click: () => Promise<void>) => {
      await click();
      await expect.poll(() => page.evaluate(() => (window as unknown as { __up: number }).__up), { timeout: 8000 }).toBeGreaterThan(0);
      await idle(page);
      const t = await page.evaluate(() => (window as unknown as { __up: number; __down: number }).__up - (window as unknown as { __down: number }).__down);
      await page.waitForTimeout(600);
      return t;
    };
    const first = await took(() => plan(page).click());
    const home = await took(() => page.locator("main a[data-transition-link][href='/']").click());
    const again = await took(() => plan(page).click());
    expect(first).toBeLessThan(1900); // 1,500 ms by the token, and the click's own task
    expect(home).toBeLessThan(1400); // 1,100 ms: the snapshot's cost comes out of the shatter, not on top of it
    expect(again).toBeLessThan(1400);
  });

  test("home arrives as the canvas lets go: the last assembled frame is the page, headline and all", async ({ page }) => {
    await boot(page);
    await page.waitForTimeout(1200);
    await plan(page).click();
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    await page.waitForTimeout(600);
    // Entrance animations stay at their first frame, so the page is compared at the moment they start, not 100 ms into them.
    await page.addStyleTag({ content: ".line-mask > span, .fade-in { animation-play-state: paused !important; }" });
    await page.clock.install();
    await page.clock.pauseAt(new Date(Date.now() + 60_000));
    await page.locator("main a[data-transition-link][href='/']").click();
    // A later kill: 1,100 ms, its assemble ending at 1,066. Step the page's clock to 1,040, giving the real route time to arrive.
    // A frame at a time: the cube's first draw waits for an observer callback in real time, and the stage's wait for it
    // (500 ms on the page's clock) must not run out inside a few steps.
    let cubeDrawn = false;
    for (let t = 0; t < 1040; t += 16) {
      await page.clock.runFor(16);
      await page.waitForTimeout(30);
      // Under load the cube's scene mounts slower than the page's clock runs (the stage waits 500 ms of it for the first frame):
      // slow the clock down until that frame is in.
      if (!cubeDrawn && (await page.evaluate(() => location.pathname)) === "/") {
        cubeDrawn = await page.evaluate(() => document.querySelector<HTMLElement>("canvas.pk-stage")?.dataset.drawn !== undefined);
        if (!cubeDrawn) await page.waitForTimeout(100);
      }
    }
    await expect(page.locator("canvas.pk-curtain")).toHaveAttribute("data-state", "running");
    expect(await page.evaluate(() => location.pathname)).toBe("/");
    await page.waitForTimeout(300); // the paint event draws the frozen frame
    const shown = await lum(await page.screenshot());
    // The page under the canvas at the same instant: what the visitor sees the moment it lets go.
    const hide = await page.addStyleTag({ content: "canvas.pk-curtain { visibility: hidden !important; }" });
    await page.waitForTimeout(300);
    const under = await lum(await page.screenshot());
    expect(shown.width).toBe(under.width);
    const diff = (a: { lum: Float32Array; width: number }, b: { lum: Float32Array }, box = { x0: 0, y0: 0, x1: a.width, y1: a.lum.length / a.width }) => {
      let changed = 0;
      let sum = 0;
      let n = 0;
      for (let y = box.y0; y < box.y1; y++) {
        for (let x = box.x0; x < box.x1; x++) {
          const d = Math.abs(a.lum[y * a.width + x] - b.lum[y * a.width + x]);
          sum += d;
          if (d > 48) changed++;
          n++;
        }
      }
      return { mean: sum / n, changed: changed / n };
    };
    // The headline is white type on near black: a snapshot that showed it risen while the page begins to rise differs on 5-8% of the screen.
    const whole = diff(shown, under);
    expect(whole.mean).toBeLessThan(3);
    expect(whole.changed).toBeLessThan(0.02);

    // And once the canvas has gone idle and the clock has run on, the headline is where the last frame had it
    // (the cube, the light and the readout have moved on by then: they are the scene's own motion).
    await hide.evaluate((el) => (el as Element).remove());
    await page.clock.runFor(300);
    await idle(page);
    await page.waitForTimeout(300);
    const after = await lum(await page.screenshot());
    const headline = diff(shown, after, { x0: 0, y0: 230, x1: 760, y1: 530 });
    expect(headline.mean).toBeLessThan(3);
    expect(headline.changed).toBeLessThan(0.02);
  });
});

test.describe("Back", () => {
  test("history back plays the reveal reversed, and a link back out of a panel plays the kill reversed", async ({ page }) => {
    const errors = watchErrors(page);
    await boot(page);
    await page.waitForTimeout(1000);
    await plan(page).click();
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    const forward = await hic(page);
    expect(forward.dirs).toEqual(["1"]); // forward only

    // The browser's Back: the page swaps at once, the curtain is closed and then assembles the home page reversed.
    await page.evaluate(() => ((window as unknown as { __hic: Hic }).__hic.dirs.length = 0));
    await page.evaluate(() => history.back());
    await expect(plan(page)).toBeFocused({ timeout: 8000 });
    await idle(page);
    expect((await hic(page)).dirs).toEqual(["-1"]);
    expect((await hic(page)).modes.at(-1)).toBe("shatter");

    // The panel's own "all work" link kills the panel in reverse, and assembles home reversed too.
    await plan(page).click();
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    await page.evaluate(() => ((window as unknown as { __hic: Hic }).__hic.dirs.length = 0));
    await page.locator("main a[data-transition-link][href='/']").click();
    await expect(page.locator("#hero-title")).toBeVisible();
    await idle(page);
    expect((await hic(page)).dirs).toEqual(["-1"]);
    expect(errors).toEqual([]);
  });

  test("the occlusion check passes after transitions and after a bfcache restore", async ({ page }) => {
    await boot(page);
    await page.waitForTimeout(1000);
    await plan(page).click();
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    await expect.poll(() => headingIsVisible(page, "h1[data-panel-heading]")).toBe(true);
    await page.evaluate(() => history.back());
    await expect(plan(page)).toBeFocused({ timeout: 8000 });
    await idle(page);
    await expect.poll(() => headingIsVisible(page)).toBe(true);

    // A bfcache restore (Playwright turns the cache off by default; the project turns it back on).
    await page.waitForLoadState("networkidle");
    await page.addInitScript(() => ((window as unknown as { __shown: boolean[] }).__shown = []));
    await page.goto("/does-not-exist");
    await page.evaluate(() => history.back());
    await expect(page.locator("#hero-title")).toBeVisible();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __hic?: Hic }).__hic?.states.length ?? 0)).toBeGreaterThan(0);
    await idle(page);
    await expect.poll(() => headingIsVisible(page)).toBe(true);
    expect(await page.locator("canvas.pk-curtain").evaluate((c) => c.children.length)).toBe(0);
    // And it works again.
    await plan(page).click();
    await expect(page).toHaveURL(new RegExp(`/work/${SLUG}`));
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    await expect.poll(() => headingIsVisible(page, "h1[data-panel-heading]")).toBe(true);
  });
});

test.describe("chunk isolation", () => {
  test("the overlay and css tiers (and a page corrected down to overlay) never download the stage", async ({ page, context }) => {
    for (const tier of ["overlay", "css"] as const) {
      const read = collectScripts(page);
      await page.goto(`/?tier=${tier}`);
      await expect(page.locator("html")).toHaveAttribute("data-tier", tier);
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(1500);
      const scripts = await allScripts(read);
      expect(scripts.length).toBeGreaterThan(0);
      for (const { url, body } of scripts) {
        expect(body, `${tier}: hic marker in ${url}`).not.toContain(MARKER("hic"));
        expect(body, `${tier}: stage in ${url}`).not.toContain(HTML_STAGE);
        expect(body, `${tier}: page sampling in ${url}`).not.toContain(SAMPLING);
      }
      await context.clearCookies();
    }
  });

  test("the hic tier does download it, and runs it", async ({ page }) => {
    const read = collectScripts(page);
    await boot(page);
    const scripts = await allScripts(read);
    expect(scripts.some(({ body }) => body.includes(HTML_STAGE) && body.includes(SAMPLING))).toBe(true);
    expect(await page.evaluate((m) => performance.getEntriesByName(m).length, MARKER("hic"))).toBe(1);
    await expect(page.locator(`canvas.${HTML_STAGE}`)).toHaveCount(1);
  });
});

test.describe("accessibility", () => {
  // The footer's render receipt (#19) names the served version on purpose; everything else must match.
  const tree = async (page: Page) =>
    (await page.locator("body").ariaSnapshot()).replaceAll(/\?tier=\w+/g, "").replace(/Served the [^·]+ version/, "Served the <tier> version");
  const route = async (page: Page, tier: "hic" | "overlay") => {
    await boot(page, `/?tier=${tier}`, tier);
    await page.waitForTimeout(800);
    const home = await tree(page);
    await plan(page).click();
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    const panel = await tree(page);
    return { home, panel };
  };

  test("the accessibility tree matches the overlay tier's, before and after a transition", async ({ browser }) => {
    const trees: Record<string, { home: string; panel: string }> = {};
    for (const tier of ["hic", "overlay"] as const) {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.route(/umami\.undrd\.app/, (r) => r.abort());
      trees[tier] = await route(page, tier);
      await context.close();
    }
    expect(trees.hic.home).toBe(trees.overlay.home);
    expect(trees.hic.panel).toBe(trees.overlay.panel);
    expect(trees.hic.home).toContain("heading");
  });

  test("text stays selectable and focus stays on the real page during and after a transition", async ({ page }) => {
    await boot(page);
    await page.waitForTimeout(1000);
    await page.locator("#hero-title").evaluate((h) => {
      const range = document.createRange();
      range.selectNodeContents(h);
      getSelection()!.removeAllRanges();
      getSelection()!.addRange(range);
    });
    expect(await page.evaluate(() => getSelection()!.toString().length)).toBeGreaterThan(10);
    await plan(page).click();
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    // The destination's own elements hold focus and the page is interactive again: not a snapshot's copy.
    expect(await page.evaluate(() => document.activeElement?.closest("canvas"))).toBeNull();
    expect(await page.evaluate(() => !(document.querySelector("main") as HTMLElement).inert)).toBe(true);
  });
});

test.describe("failure paths", () => {
  test("a context lost while the page assembles is a cut, and the restored context plays the next one", async ({ page }) => {
    const errors = watchErrors(page);
    await boot(page);
    await page.waitForTimeout(1000);
    await plan(page).click();
    await expect(page.locator("html")).toHaveAttribute("data-transition", "open", { timeout: 8000 });
    await page.evaluate(() => {
      const gl = document.querySelector<HTMLCanvasElement>("canvas.pk-curtain")!.getContext("webgl2")!;
      const lose = gl.getExtension("WEBGL_lose_context")!; // not available once the context is lost: keep it
      lose.loseContext();
      setTimeout(() => lose.restoreContext(), 300);
    });
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 4000 });
    await idle(page);
    await expect.poll(() => headingIsVisible(page, "h1[data-panel-heading]")).toBe(true);

    // The restored context rebuilds the renderer and its textures: the next transition shatters again.
    await page.waitForTimeout(800);
    await page.evaluate(() => ((window as unknown as { __hic: Hic }).__hic.modes.length = 0));
    await page.locator("main a[data-transition-link][href='/']").click();
    await expect(page.locator("#hero-title")).toBeVisible();
    await idle(page);
    expect((await hic(page)).modes).toContain("shatter");
    expect(errors).toEqual([]);
  });

  test("a snapshot the browser cannot read is a cut, not a stuck curtain", async ({ page }) => {
    const errors = watchErrors(page);
    await boot(page);
    await page.waitForTimeout(1000);
    await page.evaluate(() => {
      WebGL2RenderingContext.prototype.texElementSubImage2D = () => {
        throw new Error("unreadable");
      };
    });
    await plan(page).click();
    await expect(page).toHaveURL(new RegExp(`/work/${SLUG}`), { timeout: 8000 });
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    expect((await hic(page)).modes).toEqual([]); // nothing was ever drawn
    await expect.poll(() => headingIsVisible(page, "h1[data-panel-heading]")).toBe(true);
    expect(errors).toEqual([]);
  });

  test("a paint loop that stops is taken over by animation frames, and the transition still ends on time", async ({ page }) => {
    await boot(page);
    await page.waitForTimeout(1000);
    // The snapshot's own paint arrives (the layout changed), but no further paint is ever requested.
    await page.evaluate(() => {
      HTMLCanvasElement.prototype.requestPaint = () => {};
    });
    const t0 = Date.now();
    await plan(page).click();
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    expect(Date.now() - t0).toBeLessThan(3500);
    expect((await hic(page)).modes).toContain("shatter");
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("a 400 ms dither carries the page's cells, with no voxels", async ({ page }) => {
    const errors = watchErrors(page);
    await boot(page);
    await page.waitForTimeout(1000);
    await frozenClick(page, 0); // reduced motion: no environment response, so no lead
    await runFor(page, 100); // half way through the 200 ms cover
    const restore = await canvasOnly(page);
    const mid = await lum(await page.screenshot());
    await restore();
    const bright = mid.lum.reduce((n, v) => n + (v > 190 ? 1 : 0), 0) / mid.lum.length;
    expect(bright).toBeGreaterThan(0.004); // the cells still showing are the page's, text and all
    expect(await page.locator("canvas.pk-curtain").getAttribute("data-mode")).toBe("dither");
    await page.clock.resume();
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await idle(page);
    const log = await hic(page);
    expect(log.modes).toEqual(["dither"]);
    expect(errors).toEqual([]);
  });
});
