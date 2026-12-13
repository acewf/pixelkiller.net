import { expect, test, type Page } from "@playwright/test";

type Tier = "hic" | "overlay" | "css";
const MARKER = (tier: Tier) => `pk-tier-module:${tier}`;

// What each project's browser is served on a plain visit (see playwright.config.ts).
const SERVED: Record<string, Tier> = { "chrome-hic": "hic", "chrome-no-hic": "hic", firefox: "overlay", webkit: "overlay", css: "css" };
const project = () => test.info().project.name;
const served = () => SERVED[project()];

// The analytics host is unreachable or irrelevant in tests: keep it off the wire and out of console assertions.
test.beforeEach(async ({ page }) => {
  await page.route(/umami\.undrd\.app/, (route) => route.abort());
});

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
      // The main box as first laid out, before any enhancer can have run.
      document.addEventListener("DOMContentLoaded", () => {
        (window as unknown as { __box: string }).__box = JSON.stringify(document.querySelector("main")?.getBoundingClientRect());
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
    const before = await page.evaluate(() => (window as unknown as { __box: string }).__box);
    expect(before).toBeTruthy();
    expect(await box()).toBe(before);
    expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBe(0);

    const cookie = (await context.cookies()).find((c) => c.name === "pk-tier");
    expect(cookie?.value).toMatch(/^overlay\.v1\.c158$/);

    // Chunk isolation: the hic page never loads hic code it cannot run, and loads overlay only via correction.
    const scripts = await allScripts(read);
    expect(scripts.some((s) => s.body.includes(MARKER("overlay")))).toBe(true);
    expect(scripts.some((s) => s.body.includes(MARKER("css")))).toBe(false);
    expect(scripts.some((s) => s.body.includes(MARKER("hic")))).toBe(false);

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
    await expect.poll(async () => (await context.cookies()).find((c) => c.name === "pk-tier")?.value).toBe("hic.v1.c158");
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
    expect(await cookie(context)).toBe("css.v1.c158");
    const next = await page.goto("/");
    expect(next?.headers()["server-timing"]).toContain('tier;desc="css"');
    expect(next?.headers()["server-timing"]).toContain('why;desc="cookie"');
    await expect(page.locator("html")).toHaveAttribute("data-detected", "hic");
    expect(await cookie(context)).toBe("css.v1.c158");
  });

  test("a plain ?tier=css writes no cookie", async ({ page, context }) => {
    await page.goto("/?tier=css");
    await expect(page.locator("html")).toHaveAttribute("data-detected", "hic");
    await page.waitForTimeout(500);
    expect(await cookie(context)).toBeUndefined();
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

  // Nothing may cover the headline. The stage canvas sits above the page (z-index 5, pointer-events: none,
  // so elementFromPoint cannot see it): compare a crop of the h1 with the stage shown and with it hidden.
  // The scene may add faint pixels there, so the PNGs are not byte-equal; but an opaque (blank) canvas
  // would flatten the text, and a flat image compresses to a fraction of the size.
  const topmostIsHeading = async () => {
    const h1 = page.locator("main h1").first();
    const shown = await h1.screenshot({ animations: "disabled" });
    await page.evaluate(() => {
      const style = document.createElement("style");
      style.id = "pk-hide";
      style.textContent = "canvas.pk-stage { visibility: hidden !important; }";
      document.head.append(style);
    });
    const hidden = await h1.screenshot({ animations: "disabled" });
    await page.evaluate(() => document.getElementById("pk-hide")?.remove());
    return hidden.length > 1000 && shown.length > hidden.length * 0.8;
  };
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
