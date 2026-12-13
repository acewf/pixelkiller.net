import { expect, test, type Page } from "@playwright/test";

type Tier = "hic" | "overlay" | "css";
const MARKER = (tier: Tier) => `pk-tier-module:${tier}`;

// What each project's browser is served on a plain visit (see playwright.config.ts).
const SERVED: Record<string, Tier> = { "chrome-hic": "hic", "chrome-no-hic": "hic", firefox: "overlay", webkit: "overlay", css: "css" };
const project = () => test.info().project.name;
const served = () => SERVED[project()];

/** The css project asks for the css tier explicitly; every other project is served by its own headers. */
function path(p = "/"): string {
  if (project() !== "css") return p;
  return `${p}${p.includes("?") ? "&" : "?"}tier=css`;
}

/** Bodies of every script the page loads, keyed by URL. */
function collectScripts(page: Page) {
  const bodies = new Map<string, Promise<string>>();
  page.on("response", (res) => {
    if (res.request().resourceType() === "script" || /\.js(\?|$)/.test(res.url())) {
      bodies.set(res.url(), res.text().catch(() => ""));
    }
  });
  return async () => [...bodies.entries()].map(async ([url, body]) => ({ url, body: await body }));
}

async function allScripts(read: () => Promise<Promise<{ url: string; body: string }>[]>) {
  return Promise.all(await read());
}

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
  });

  test("the served tier's enhancer is ready", async ({ page }) => {
    test.skip(project() !== "chrome-hic" && project() !== "css", "firefox and webkit may detect a lower tier; no-hic corrects");
    const errors: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error" && !/umami|Failed to load resource/i.test(m.text())) errors.push(m.text());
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
    const before = await box();
    await expect(page.locator("html")).toHaveAttribute("data-enhancer", "overlay");
    await page.waitForLoadState("networkidle");
    expect(await box()).toBe(before);
    expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBe(0);

    const cookie = (await context.cookies()).find((c) => c.name === "pk-tier");
    expect(cookie?.value).toMatch(/^overlay\.v1\.c158$/);

    // Chunk isolation: the hic page never loads hic code it cannot run, and loads overlay only via correction.
    const scripts = await allScripts(read);
    expect(scripts.some((s) => s.body.includes(MARKER("overlay")))).toBe(true);
    expect(scripts.some((s) => s.body.includes(MARKER("css")))).toBe(false);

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
    const res = await page.goto("/?tier=overlay");
    expect(res?.headers()["server-timing"]).toContain('tier;desc="overlay"');
    await expect(page.locator("html")).toHaveAttribute("data-enhancer", "overlay");
    await expect.poll(async () => (await context.cookies()).find((c) => c.name === "pk-tier")?.value).toBe("hic.v1.c158");
    await expect(page.locator("html")).toHaveAttribute("data-tier", "overlay"); // not switched mid-page

    const next = await page.goto("/");
    expect(next?.headers()["server-timing"]).toContain('tier;desc="hic"');
    expect(next?.headers()["server-timing"]).toContain('why;desc="cookie"');
  });
});

test("main.innerText is identical in every tier", async ({ page }) => {
  const text: Record<string, string> = {};
  for (const tier of ["hic", "overlay", "css"] as const) {
    await page.goto(`/?tier=${tier}`);
    await expect(page.locator("html")).toHaveAttribute("data-tier", tier);
    text[tier] = await page.locator("main").innerText();
  }
  expect(text.hic.length).toBeGreaterThan(200);
  expect(text.overlay).toBe(text.hic);
  expect(text.css).toBe(text.hic);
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
  await page.goto(path());
  await expect(page.locator("main h1").first()).toBeVisible();
  // textContent, not innerText: innerText follows scroll-driven reveals, which a restored scroll position changes.
  const main = () => page.locator("main").textContent();
  const text = await main();
  expect(text).toContain("pixels");

  await page.goto(path("/does-not-exist"));
  await page.goBack();
  await expect.poll(main).toBe(text);
  await expect(page.locator("main h1").first()).toBeVisible();

  await page.goForward();
  await expect.poll(main).toContain("Page not found");
  await page.goBack();
  await expect.poll(main).toBe(text);
  await expect(page.locator("main h1").first()).toBeVisible();
});
