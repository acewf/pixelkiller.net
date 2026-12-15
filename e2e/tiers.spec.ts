import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { allScripts, collectScripts, ERA_STAGE, HTML_STAGE, MARKER, path, project, SAMPLING, served } from "./helpers";
import { career } from "../src/content/career";
import { headingIsVisible } from "./occlusion";

// The cookie records the browser's Chromium major (`<tier>.v1.c<major>`): read it from the running browser, not a pinned
// number, so a browser update doesn't fail the suite.
const major = (context: import("@playwright/test").BrowserContext) => Number(context.browser()?.version().split(".")[0]);

// The analytics host is unreachable or irrelevant in tests: keep it off the wire and out of console assertions.
test.beforeEach(async ({ page }) => {
  await page.route(/umami\.undrd\.app/, (route) => route.abort());
});

test.describe("served tier and chunk isolation", () => {
  test("serves its tier and ships only that tier's JS", async ({ page }) => {
    const read = collectScripts(page);
    const res = await page.goto(path());
    await page.waitForLoadState("networkidle");

    const tier = served();
    expect(res?.headers()["server-timing"]).toContain(`tier;desc="${tier}"`);
    await expect(page.locator("html")).toHaveAttribute("data-tier", tier);

    const scripts = await allScripts(read);
    expect(scripts.length).toBeGreaterThan(0);
    for (const other of ["hic", "overlay", "css"] as const) {
      // chrome-no-hic is served hic, then loads the overlay enhancer: its own test checks the markers.
      if (other === tier || project() === "chrome-no-hic") continue;
      for (const { url, body } of scripts) expect(body, `${other} marker in ${url}`).not.toContain(MARKER(other));
    }
    // The era stage runs on WebGL: the css tier never downloads it.
    if (tier === "css") for (const { url, body } of scripts) expect(body, `era stage in ${url}`).not.toContain(ERA_STAGE);
    // The html-in-canvas stage and its textured shader are the hic tier's alone.
    if (tier !== "hic" && project() !== "chrome-no-hic") {
      for (const { url, body } of scripts) {
        expect(body, `html stage in ${url}`).not.toContain(HTML_STAGE);
        expect(body, `page sampling in ${url}`).not.toContain(SAMPLING);
      }
    }
    // Next's legacy polyfill module is replaced in the build (next.config.ts turbopack.resolveAlias, src/lib/polyfills.ts):
    // an alias a Next upgrade no longer matches would ship its shims again. The pattern finds them in Next's own module.
    const legacy = /String\.prototype\.trimStart=String\.prototype\.trimLeft|Object\.hasOwn\|\|\(Object\.hasOwn=/;
    expect(readFileSync("node_modules/next/dist/build/polyfills/polyfill-module.js", "utf8")).toMatch(legacy);
    for (const { url, body } of scripts) expect(body, `legacy polyfills in ${url}`).not.toMatch(legacy);
  });

  test("the served tier's enhancer is ready", async ({ page }) => {
    test.skip(project() !== "chrome-hic" && project() !== "css", "firefox and webkit may detect a lower tier; no-hic corrects");
    const errors: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error" && !m.location().url.includes("umami.undrd.app")) errors.push(m.text());
    });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(path());
    await expect(page.locator("html")).toHaveAttribute("data-enhancer", served());
    expect(await page.evaluate((m) => performance.getEntriesByName(m).length, MARKER(served()))).toBe(1);
    expect(errors).toEqual([]);
  });
});

test.describe("wrong guess, too high", () => {
  test.skip(() => project() !== "chrome-no-hic");

  test("corrects to overlay with no layout shift, remembers it, and the next load is overlay", async ({ page, context }) => {
    await page.addInitScript(() => {
      // The main box as laid out once the fonts are in (reading it before they swap makes the comparison flaky), before any enhancer can have run.
      document.addEventListener("DOMContentLoaded", () => {
        void (document.fonts?.ready ?? Promise.resolve()).then(() => {
          (window as unknown as { __box: string }).__box = JSON.stringify(document.querySelector("main")?.getBoundingClientRect());
        });
      });
      (window as unknown as { __cls: number }).__cls = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) {
          if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    });

    const read = collectScripts(page);
    const res = await page.goto("/");
    expect(res?.headers()["server-timing"]).toContain('tier;desc="hic"');
    await expect(page.locator("html")).toHaveAttribute("data-tier", "hic");

    const box = () => page.locator("main").evaluate((el) => JSON.stringify(el.getBoundingClientRect()));
    await expect(page.locator("html")).toHaveAttribute("data-enhancer", "overlay");
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(() => page.evaluate(() => (window as unknown as { __box?: string }).__box)).toBeTruthy();
    const before = await page.evaluate(() => (window as unknown as { __box: string }).__box);
    expect(before).toBeTruthy();
    expect(await box()).toBe(before);
    expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBe(0);

    const cookie = (await context.cookies()).find((c) => c.name === "pk-tier");
    expect(cookie?.value).toBe(`overlay.v1.c${major(context)}`);

    // Chunk isolation: the hic page never loads hic code it cannot run, and loads overlay only via correction.
    const scripts = await allScripts(read);
    expect(scripts.some((s) => s.body.includes(MARKER("overlay")))).toBe(true);
    expect(scripts.some((s) => s.body.includes(MARKER("css")))).toBe(false);
    expect(scripts.some((s) => s.body.includes(MARKER("hic")))).toBe(false);
    expect(scripts.some((s) => s.body.includes(HTML_STAGE) || s.body.includes(SAMPLING))).toBe(false); // the corrected page never fetched the stage

    const next = await page.reload();
    expect(next?.headers()["server-timing"]).toContain('tier;desc="overlay"');
    expect(next?.headers()["server-timing"]).toContain('why;desc="cookie"');
    await expect(page.locator("html")).toHaveAttribute("data-tier", "overlay");
    await expect(page.locator("html")).toHaveAttribute("data-enhancer", "overlay");
  });
});

test.describe("analytics", () => {
  test.skip(() => project() !== "chrome-no-hic");

  test("sends render-tier once per session", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __tracked: unknown[][]; umami: unknown };
      w.__tracked = [];
      w.umami = { track: (...args: unknown[]) => w.__tracked.push(args) };
    });
    await page.goto("/");
    const tracked = () => page.evaluate(() => (window as unknown as { __tracked: unknown[][] }).__tracked);
    await expect.poll(tracked).toEqual([["render-tier", { served: "hic", detected: "overlay", why: "client-hints", corrected: true }]]);
    // A reload in the same session (now served from the cookie) sends nothing more.
    await page.reload();
    await page.waitForTimeout(800);
    expect(await tracked()).toEqual([]);
  });
});

test.describe("wrong guess, too low", () => {
  test.skip(() => project() !== "chrome-hic");

  test("remembers hic without switching mid-page; the next navigation is hic", async ({ page, context }) => {
    // The first document request claims Chromium 150, so the server guesses overlay from client hints.
    let first = true;
    await page.route("**/", async (route) => {
      if (route.request().resourceType() !== "document" || !first) return route.fallback();
      first = false;
      // route.continue() cannot change a client hint (Chrome adds its own on the wire), so fetch it ourselves.
      const upstream = await route.fetch({ headers: { ...route.request().headers(), "sec-ch-ua": '"Chromium";v="150"' } });
      await route.fulfill({ response: upstream });
    });
    const res = await page.goto("/");
    expect(res?.headers()["server-timing"]).toContain('tier;desc="overlay"');
    expect(res?.headers()["server-timing"]).toContain('why;desc="client-hints"');
    await expect(page.locator("html")).toHaveAttribute("data-enhancer", "overlay");
    await expect.poll(async () => (await context.cookies()).find((c) => c.name === "pk-tier")?.value).toBe(`hic.v1.c${major(context)}`);
    await expect(page.locator("html")).toHaveAttribute("data-tier", "overlay"); // not switched mid-page

    const next = await page.goto("/");
    expect(next?.headers()["server-timing"]).toContain('tier;desc="hic"');
    expect(next?.headers()["server-timing"]).toContain('why;desc="cookie"');
  });
});

test.describe("pinned tiers", () => {
  test.skip(() => project() !== "chrome-hic");
  const cookie = (context: import("@playwright/test").BrowserContext) =>
    context.cookies().then((all) => all.find((c) => c.name === "pk-tier")?.value);

  test("?tier=css&remember survives the probe and a reload", async ({ page, context }) => {
    await page.goto("/?tier=css&remember");
    // The probe detects hic here (an upward finding) and must not overwrite the pinned css.
    await expect(page.locator("html")).toHaveAttribute("data-detected", "hic");
    expect(await cookie(context)).toBe(`css.v1.c${major(context)}`);
    const next = await page.goto("/");
    expect(next?.headers()["server-timing"]).toContain('tier;desc="css"');
    expect(next?.headers()["server-timing"]).toContain('why;desc="cookie"');
    await expect(page.locator("html")).toHaveAttribute("data-detected", "hic");
    expect(await cookie(context)).toBe(`css.v1.c${major(context)}`);
  });

  test("a plain ?tier=css writes no cookie", async ({ page, context }) => {
    await page.goto("/?tier=css");
    await expect(page.locator("html")).toHaveAttribute("data-detected", "hic");
    await page.waitForTimeout(500);
    expect(await cookie(context)).toBeUndefined();
  });
});

test("the receipt names the served tier", async ({ page }) => {
  test.skip(project() !== "chrome-hic" && project() !== "css", "the other projects may be corrected");
  await page.goto(path());
  const name = { hic: "html-in-canvas", overlay: "overlay", css: "CSS" }[served()];
  await expect(page.locator("footer p.label-mono")).toContainText(`Served the ${name} version · static · chosen on the server`);
  await expect(page.locator("footer p.label-mono")).toContainText("0 KB of fallback code");
});

test("main.innerText is identical in every tier, on every route", async ({ page }) => {
  for (const route of ["/", ...career.projects.map((p) => `/work/${p.slug}`)]) {
    const text: Record<string, string> = {};
    const odometers: Record<string, string[]> = {};
    for (const tier of ["hic", "overlay", "css"] as const) {
      await page.goto(`${route}?tier=${tier}`);
      await expect(page.locator("html")).toHaveAttribute("data-tier", tier);
      // The corridors' year odometers (aria-hidden, decorative) roll by scroll in hic and overlay and stand still in css by
      // design (1b32ebd), and WebKit's innerText of their clipped digit strips follows that: they are compared as markup
      // below. The era stage's props layer (aria-hidden: an era's tags and stickers, placed from its camera) exists only
      // where WebGL draws it, on project pages too since #28, and shows once the stage has drawn. The intro's cell count
      // (aria-hidden) counts up with the loader while the hero holds (r3-cube). All three are left out of the text.
      odometers[tier] = await page.locator("main .pk-odo").evaluateAll((els) => els.map((el) => el.textContent ?? ""));
      const hide = await page.addStyleTag({ content: "main :is(.pk-odo, .pk-era-props, .pk-intro-count) { display: none !important; }" });
      text[tier] = await page.locator("main").innerText();
      await hide.evaluate((el) => (el as Element).remove());
    }
    expect(text.hic.length, route).toBeGreaterThan(200);
    expect(text.overlay, route).toBe(text.hic);
    expect(text.css, route).toBe(text.hic);
    expect(odometers.overlay, route).toEqual(odometers.hic);
    expect(odometers.css, route).toEqual(odometers.hic);
  }
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("skips the intro in every tier", async ({ page }) => {
    await page.goto(path());
    await expect(page.locator("html")).toHaveAttribute("data-intro", "done");
    await page.waitForTimeout(800);
    await expect(page.locator("html")).toHaveAttribute("data-intro", "done");
    await expect(page.locator("main")).toBeVisible();
  });
});

test("404 is styled", async ({ page }) => {
  const res = await page.goto(path("/does-not-exist"));
  expect(res?.status()).toBe(404);
  await expect(page.locator("main h1")).toBeVisible();
  await expect(page.locator("main h1")).not.toBeEmpty();
});

test("back and forward show the page, not a blank canvas", async ({ page }) => {
  const chrome = project().startsWith("chrome") || project() === "css";
  await page.addInitScript(() => {
    sessionStorage.setItem("pk-intro", "1"); // no intro: the page is in its final state
    const w = window as unknown as { __pageshow: boolean[] };
    w.__pageshow = [];
    addEventListener("pageshow", (e) => w.__pageshow.push(e.persisted));
  });
  await page.goto(path());
  await expect(page.locator("main h1").first()).toBeVisible();
  // textContent, not innerText: innerText follows scroll-driven reveals, which a restored scroll position changes.
  const main = () => page.locator("main").textContent();
  const text = await main();
  expect(text).toContain("pixels");

  // Nothing may cover the headline: count bright pixels with every canvas shown and hidden (e2e/occlusion.ts).
  const topmostIsHeading = () => headingIsVisible(page);
  await expect.poll(topmostIsHeading).toBe(true);

  // history.back() rather than page.goBack(): a bfcache restore fires no load event, which goBack waits for.
  const back = () => page.evaluate(() => history.back());
  const forward = () => page.evaluate(() => history.forward());

  await page.goto(path("/does-not-exist"));
  await back();
  await expect.poll(main).toBe(text);
  await expect(page.locator("main h1").first()).toBeVisible();
  await expect.poll(topmostIsHeading).toBe(true);
  if (chrome) {
    // Chrome only: the page really came out of the back-forward cache (Playwright disables it by default).
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __pageshow: boolean[] }).__pageshow))
      .toContain(true);
  }

  await forward();
  await expect.poll(main).toContain("Page not found");
  await back();
  await expect.poll(main).toBe(text);
  await expect(page.locator("main h1").first()).toBeVisible();
  await expect.poll(topmostIsHeading).toBe(true);
});
