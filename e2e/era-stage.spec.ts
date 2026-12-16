import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { hSpan, landRise, type Extent } from "../src/webgl/eras/build";
import { allScripts, collectScripts, ERA_MODULE, ERA_STAGE, path, project } from "./helpers";

/**
 * The era stage (#30 to #33): the canvas under Work, its director, the voxel hand-over, and the era modules (Undrd,
 * Ledger, Square Enix, Gamesys, Nutri-Ventures, Mobbit, Leo Burnett, Pkage, Novabase). Under `?perf` the director exposes `window.__pkEra` (builds, `h`, cubes drawn last
 * frame, the Gamesys win's cubes, frames drawn, each module's own state). The WebGL checks run in the chrome-hic
 * project; the css project checks that none of this is ever downloaded.
 */

interface EraHook {
  builds: number[];
  h: number[];
  cubes: number;
  burst: number;
  frames: number;
  era: number;
  loaded: string[];
}
/** An era module's own state, as its `debug()` reports it. */
const stateOf = <T,>(page: Page, id: string) =>
  page.evaluate((era) => (window as unknown as { __pkEra: { state(id: string): unknown } }).__pkEra.state(era), id) as Promise<T>;
interface Reels {
  line: number[];
  spin: number;
  pay: number;
  wins: number;
  burst: number;
}
const hook = (page: Page) => page.evaluate(() => (window as unknown as { __pkEra?: EraHook }).__pkEra && { ...(window as unknown as { __pkEra: EraHook }).__pkEra, builds: [...(window as unknown as { __pkEra: EraHook }).__pkEra.builds], h: [...(window as unknown as { __pkEra: EraHook }).__pkEra.h] });
const POOL = { wide: 297, narrow: 90 };
/** The Gamesys win: gold cubes, 40 from 900 px up, 18 below. */
const BURST = { wide: 40, narrow: 18 };
const UNDRD_ROW = "undrd-control";
const NUTRI_ROW = "nutri-ventures";
/** Eras by their place in Work (0-based), as the hand-overs count them. */
const ERA = { undrd: 0, ledger: 1, squareEnix: 2, gamesys: 3, nutri: 4, mobbit: 5, leo: 6, pkage: 7, novabase: 8 } as const;
/** The eras with a module of their own. */
const MODULES = ["undrd", "ledger", "square-enix", "gamesys", "nutri-ventures", "mobbit", "leo-burnett", "pkage", "novabase"];
interface Quest {
  plates: number[];
  relic: number;
  raised: boolean;
  rows: number;
}
interface Board {
  serving: number;
  shown: number;
  taken: number;
}
interface Table {
  morph: number;
  target: number;
  angle: number;
  product: string;
  stickers: number;
}
/** The eras that bend their build (their modules' `lead` and `tail`): the hand-overs are measured with them. */
const BENDS: Record<string, Partial<Extent>> = { gamesys: { tail: 0.8 }, "nutri-ventures": { lead: 0.9 } };
/** Below 900 px the eras whose hand-over in lands as their slot comes wholly on screen (their modules' `landsInSlot`). */
const LANDS_IN_SLOT = ["leo-burnett"];

test.beforeEach(async ({ page }) => {
  await page.route(/umami\.undrd\.app/, (route) => route.abort());
  await page.addInitScript(() => sessionStorage.setItem("pk-intro", "1"));
});

/** The page with the era stage's test hook, mounted. */
async function boot(page: Page, url = "/?perf") {
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(() => page.evaluate(() => !!(window as unknown as { __pkEra?: unknown }).__pkEra), { timeout: 8000 }).toBe(true);
}

/**
 * Presses an era's toy as a visitor can: below 900 px only once its scene's slot is on screen under the header, where
 * eras.css lets the toy take a tap (EraInView, `data-scene`). From 900 px up it is a plain click.
 */
async function pressToy(page: Page, id: string) {
  await showToy(page, id);
  const b = page.locator(`#toy-${id}`);
  if (page.viewportSize()!.width >= 900) return b.click();
  // A thumb's press where the button is: Playwright's click() would first scroll the button's scroll margin (its slot,
  // eras.css) into view, which a tap never does, and move the era off its built position.
  await expect(b).toBeEnabled();
  const box = (await b.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

/**
 * Below 900 px, brings an era's slot on screen where its build has landed (its top just past the header's edge, still
 * over 90% on screen: a phone's era finishes building as its slot nears the header) and waits for its toy to show;
 * from 900 px up, nothing.
 */
async function showToy(page: Page, id: string) {
  const b = page.locator(`#toy-${id}`);
  if (page.viewportSize()!.width < 900) {
    await page.evaluate((era) => {
      const slot = document.querySelector(`#era-${era} > [data-slot]`)!.getBoundingClientRect();
      const head = document.querySelector(".pk-header")!.getBoundingClientRect().bottom;
      window.scrollTo({ top: slot.top + scrollY - head + 0.08 * slot.height, behavior: "instant" });
    }, id);
    await expect.poll(() => b.evaluate((el) => (el.closest(".pk-era__toy") as HTMLElement).dataset.scene), { message: `${id}: slot on screen` }).toBe("in");
  }
}

/**
 * Scrolls without a glide and waits for the builds and hand-overs to settle on the position: once the stage has drawn
 * a frame there (where the page moved), and two readings in a row agree.
 */
async function scrollTo(page: Page, y: number) {
  const before = await page.evaluate((top) => {
    const moved = Math.round(scrollY) !== top;
    const frames = (window as unknown as { __pkEra: EraHook }).__pkEra.frames;
    window.scrollTo({ top, behavior: "instant" });
    return moved ? frames : -1;
  }, Math.round(y));
  // Three readings in a row, 400 ms: under load (several WebKit workers) the stage's frames come slowly enough for two
  // readings 150 ms apart to agree mid-ease.
  let last = "";
  let agreed = 0;
  await expect
    .poll(
      async () => {
        const s = await hook(page);
        const now = JSON.stringify([s?.builds, s?.h, s?.loaded]);
        agreed = now === last && (s?.frames ?? 0) > before ? agreed + 1 : 0;
        last = now;
        return agreed >= 2;
      },
      { intervals: [200], timeout: 8000 },
    )
    .toBe(true);
}

/** The eras' extents in the document, as the director measures them. */
const extents = async (page: Page): Promise<Extent[]> =>
  (
    await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("#work section[data-era]")].map((s) => {
        const r = s.getBoundingClientRect();
        const slot = s.querySelector(":scope > [data-slot]")!.getBoundingClientRect();
        return { id: s.dataset.era!, top: r.top + scrollY, bot: r.bottom + scrollY, vh: innerHeight, slot: innerWidth < 900 ? slot.bottom - r.top : 0 };
      }),
    )
  ).map(({ id, vh, slot, ...e }) => {
    const bent = { ...e, ...BENDS[id] };
    return slot && LANDS_IN_SLOT.includes(id) ? { ...bent, rise: landRise(bent, slot - vh / 2, vh) } : bent;
  });

/** The scroll position at the middle of hand-over j (0: floor to Undrd, 1: Undrd to Ledger, ... 9: Novabase to floor). */
async function handOver(page: Page, j: number, at = 0.5) {
  const eras = await extents(page);
  const vh = await page.evaluate(() => innerHeight);
  const [a, b] = hSpan(eras[j - 1] ?? null, eras[j] ?? null, vh);
  return a + (b - a) * at - vh / 2;
}

const SIZES = [
  // `overlap`: a phone's corridors are short (20 svh), so the two eras of a hand-over can both pass 0.5 mid-way.
  { name: "1440", viewport: { width: 1440, height: 900 }, pool: POOL.wide, overlap: false },
  { name: "390", viewport: { width: 390, height: 844 }, pool: POOL.narrow, overlap: true },
] as const;

test.describe("css tier", () => {
  test.skip(() => project() !== "css", "the css project");

  test("downloads no era stage code and no model, whatever is scrolled through", async ({ page }) => {
    const read = collectScripts(page);
    const models: string[] = [];
    page.on("request", (r) => {
      if (/\/models\//.test(r.url())) models.push(r.url());
    });
    await page.goto(path("/"));
    await page.waitForLoadState("networkidle");
    for (const id of ["era-undrd", "era-ledger", "era-square-enix", "era-gamesys", "era-mobbit", "era-leo-burnett", "era-pkage", "era-novabase", "roles"]) {
      await page.locator(`#${id}`).evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
      await page.waitForTimeout(250);
    }
    await page.waitForLoadState("networkidle");
    const scripts = await allScripts(read);
    expect(scripts.length).toBeGreaterThan(0);
    for (const { url, body } of scripts) {
      expect(body, `era stage in ${url}`).not.toContain(ERA_STAGE);
      for (const id of MODULES) expect(body, `era module ${id} in ${url}`).not.toContain(ERA_MODULE(id));
    }
    expect(models, "models fetched in the css tier").toEqual([]);
    await expect(page.locator("canvas.pk-era-stage")).toBeHidden();
    // The css tier's own floor: the grid plane and each built era's plate.
    await expect(page.locator(".pk-grid-plane")).toHaveCount(1);
    for (const id of MODULES) {
      await expect(page.locator(`#era-${id} .pk-plate svg`), id).toHaveCount(1);
      // A plate is inline SVG of at most 6 kB.
      expect((await page.locator(`#era-${id} .pk-plate`).innerHTML()).length, id).toBeLessThanOrEqual(6000);
    }
    // The light era keeps its own ground, and its corridors their gradients: there is no stage to draw them.
    expect(await page.locator("#era-nutri-ventures").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(255, 243, 214)");
    expect(await page.locator(".pk-corridor[data-ramp]").first().evaluate((el) => getComputedStyle(el).backgroundImage)).toMatch(/^linear-gradient/);
    // Short corridors.
    const corridor = await page.locator(".pk-corridor").first().evaluate((el) => el.getBoundingClientRect().height / innerHeight);
    expect(corridor).toBeCloseTo(0.24, 2);
  });
});

test.describe("era stage", () => {
  // Firefox and WebKit run the same stage, served the overlay tier (#34); chrome-no-hic is chrome-hic's stage again.
  test.skip(() => !["chrome-hic", "firefox", "webkit"].includes(project()), "WebGL tiers: chrome-hic, firefox and webkit");

  test("never more than three WebGL contexts on the page", async ({ page }) => {
    await page.addInitScript(() => {
      const live = new Set<HTMLCanvasElement>();
      const w = window as unknown as { __contexts: { max: number } };
      w.__contexts = { max: 0 };
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        const ctx = (get as (...a: unknown[]) => RenderingContext | null).call(this, type, ...rest);
        if (ctx && /^webgl/.test(type) && !(ctx as WebGL2RenderingContext).isContextLost()) {
          live.add(this);
          const ext = (ctx as WebGL2RenderingContext).getExtension("WEBGL_lose_context");
          if (ext && !(ext as unknown as { __wrapped?: boolean }).__wrapped) {
            const lose = ext.loseContext.bind(ext);
            ext.loseContext = () => {
              live.delete(this);
              lose();
            };
            (ext as unknown as { __wrapped?: boolean }).__wrapped = true;
          }
          for (const c of [...live]) if (!c.isConnected && c !== this) live.delete(c);
          w.__contexts.max = Math.max(w.__contexts.max, live.size);
        }
        return ctx as never;
      } as typeof get;
    });
    await boot(page, "/?perf#project-" + UNDRD_ROW);
    for (const id of ["era-undrd", "era-ledger", "era-gamesys", "roles"]) {
      await page.locator(`#${id}`).evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
      await page.waitForTimeout(400);
    }
    await page.locator(`#project-${UNDRD_ROW}`).evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
    await page.waitForTimeout(600);
    await page.locator(`#project-${UNDRD_ROW} h4 a`).click();
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await page.locator("main a[data-transition-link][href='/']").first().click();
    await expect(page.locator(`#project-${UNDRD_ROW}`)).toBeInViewport({ timeout: 8000 });
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => (window as unknown as { __contexts: { max: number } }).__contexts.max)).toBeLessThanOrEqual(3);
  });

  test("fetches an era's module and its model only once its section is within 1.5 viewports, the model's lower detail below Q2", async ({ page }) => {
    const read = collectScripts(page);
    const models: string[] = [];
    page.on("request", (r) => {
      if (/\/models\/eras\//.test(r.url())) models.push(new URL(r.url()).pathname);
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    // Past Roles, every era is more than 1.5 viewports away. (Landed on #roles, Novabase is 1.15 viewports up, so near by
    // the rule; Chrome draws nothing there only because Work's edge merely touches the viewport, and Firefox does.)
    await boot(page, "/?perf#craft");
    await page.waitForTimeout(1200);
    await page.waitForLoadState("networkidle");
    const before = await allScripts(read);
    expect(before.some((s) => s.body.includes(ERA_STAGE)), "the stage itself is loaded").toBe(true);
    expect(before.some((s) => s.body.includes(ERA_MODULE("undrd"))), "Undrd before its section is near").toBe(false);
    expect((await hook(page))?.loaded).toEqual([]);
    expect(models, "no model before its era is near").toEqual([]);
    await page.locator("#era-undrd").evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
    await expect.poll(async () => (await hook(page))?.loaded, { timeout: 8000 }).toEqual(["undrd"]);
    await page.waitForLoadState("networkidle");
    const after = await allScripts(read);
    expect(after.some((s) => s.body.includes(ERA_MODULE("undrd")))).toBe(true);
    // Its model, at the detail the ladder is at, and no other era's.
    const quality = (await page.evaluate(() => (window as unknown as { __pkEra: { quality: number } }).__pkEra.quality)) as number;
    await expect.poll(() => models.length, { timeout: 8000 }).toBeGreaterThan(0);
    expect(models[0]).toBe(quality < 2 ? "/models/eras/undrd.lo.glb" : "/models/eras/undrd.glb");
    expect(models.every((m) => m.startsWith("/models/eras/undrd")), `${models}`).toBe(true);
  });

  test("draws an era's model at the ladder's level: the lower detail at Q1, the full one at Q2", async ({ page }) => {
    for (const [q, file] of [
      [1, "/models/eras/ledger.lo.glb"],
      [2, "/models/eras/ledger.glb"],
    ] as const) {
      const models: string[] = [];
      page.on("request", (r) => {
        if (/\/models\/eras\//.test(r.url())) models.push(new URL(r.url()).pathname);
      });
      await page.setViewportSize({ width: 1440, height: 900 });
      await boot(page, `/?perf&quality=${q}`);
      await page.locator("#era-ledger").evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
      await expect.poll(() => models.includes(file), { timeout: 8000 }).toBe(true);
      page.removeAllListeners("request");
    }
  });

  test("parks: zero frames over 2 s above Work, on the bare floor, and in Roles", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await boot(page);
    const vh = 900;
    const work = await page.locator("#work").evaluate((el) => el.getBoundingClientRect().top + scrollY);
    const roles = await page.locator("#roles").evaluate((el) => el.getBoundingClientRect().top + scrollY);
    const novabase = (await extents(page))[8];
    const undrd = (await extents(page))[0];
    for (const [where, y] of [
      ["above Work", 0],
      ["on the bare floor, under the Work heading", Math.max(work - 0.85 * vh, undrd.top - 1.1 * vh)],
      ["on the bare floor, after the last era", novabase.bot + 0.75 * vh - vh / 2],
      ["in Roles", roles + 200],
    ] as const) {
      await scrollTo(page, y);
      const s = await hook(page);
      expect(s!.builds.every((b) => b === 0), `${where}: ${s!.builds}`).toBe(true);
      await page.waitForTimeout(300);
      const before = (await hook(page))!.frames;
      await page.waitForTimeout(2000);
      expect((await hook(page))!.frames - before, where).toBe(0);
    }
  });

  test("the cube's canvas draws no frame once the era stage has the cube, however the page scrolls through the fold", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await boot(page);
    const hero = await page.locator("#top").evaluate((el) => (el as HTMLElement).offsetHeight);
    await scrollTo(page, hero * 0.3);
    await page.waitForTimeout(500);
    const frames = () => page.evaluate(() => (window as unknown as { __pkScene: { frames: number } }).__pkScene.frames);
    const before = await frames();
    // Wheel steps and jumps, all past the hand-off: the scroll, the safe zones and the framing move; the cube does not.
    await page.mouse.move(720, 450);
    for (let i = 0; i < 12; i++) {
      await page.mouse.wheel(0, 20);
      await page.waitForTimeout(40);
    }
    await scrollTo(page, hero * 0.6);
    await page.waitForTimeout(600);
    expect(await frames()).toBe(before);
  });

  for (const size of SIZES) {
    test.describe(size.name, () => {
      test.use({ viewport: size.viewport });

      test("cubes only in a hand-over: none at each era's peak and on the bare floor, the whole pool mid hand-over", async ({ page }) => {
        test.setTimeout(90_000);
        await boot(page);
        const eras = await extents(page);
        const vh = size.viewport.height;
        let s: EraHook;
        for (const i of Object.values(ERA)) {
          await scrollTo(page, (eras[i].top + eras[i].bot) / 2 - vh / 2);
          s = (await hook(page))!;
          expect(s.builds[i], `era ${i}`).toBe(1);
          expect(s.cubes, `era ${i}`).toBe(0);
          expect(s.burst, `era ${i}`).toBe(0);
        }
        await scrollTo(page, eras[0].top - 1.5 * vh);
        expect((await hook(page))!.cubes).toBe(0);
        // All ten: floor to Undrd, Undrd to Ledger, Ledger to Square Enix, Square Enix to Gamesys, Gamesys to
        // Nutri-Ventures (in the dawn), Nutri-Ventures to Mobbit (in the dusk), Mobbit to Leo Burnett, Leo Burnett to
        // Pkage, Pkage to Novabase (into the second dawn), Novabase to the floor (in its dusk).
        for (let j = 0; j < 10; j++) {
          await scrollTo(page, await handOver(page, j));
          s = (await hook(page))!;
          expect(s.h[j], `hand-over ${j}`).toBeGreaterThan(0.3);
          expect(s.h[j], `hand-over ${j}`).toBeLessThan(0.7);
          expect(s.cubes, `hand-over ${j}`).toBe(size.pool);
          // Two eras never both above 0.5; on a phone, only the two this hand-over joins (eras j - 1 and j).
          const above = s.builds.flatMap((b, i) => (b > 0.5 ? [i] : []));
          if (size.overlap) expect(above.filter((i) => i !== j - 1 && i !== j), `hand-over ${j}: ${s.builds}`).toEqual([]);
          else expect(above.length, `hand-over ${j}: ${s.builds}`).toBeLessThanOrEqual(1);
        }
      });

      test("conserves matter in every frame of every hand-over: pieces at rest, cubes in the air, splits and merges (#35)", async ({ page }) => {
        test.setTimeout(240_000);
        await boot(page);
        type M = { restA: number; flying: number; restB: number; splits: number; merges: number; h: number; a: number; b: number; cubes: number };
        const matter = () => page.evaluate(() => (window as unknown as { __pkEra: { matter(): M | null } }).__pkEra.matter());
        for (let j = 0; j < 10; j++) {
          for (let i = 0; i <= 8; i++) {
            await scrollTo(page, await handOver(page, j, Math.min(0.995, Math.max(0.005, i / 8))));
            const s = (await hook(page))!;
            const m = await matter();
            if (s.h[j] <= 0 || s.h[j] >= 1) continue;
            const where = `hand-over ${j}, frame ${i}, h ${s.h[j].toFixed(3)}`;
            expect(m, where).not.toBeNull();
            expect(m!.h, where).toBeCloseTo(s.h[j], 6);
            // The loaded pair is this hand-over's, drawn over the whole pool, and nothing is made or lost.
            expect(m!.cubes, where).toBe(size.pool);
            expect(s.cubes, where).toBe(size.pool);
            expect(m!.restA + m!.flying + m!.restB - m!.splits + m!.merges, where).toBe(m!.a);
            if (i === 4) expect(m!.flying, where).toBe(size.pool);
          }
        }
      });

      test("Undrd's tool throws chips as it cuts, from the toy-free stage only at Q2, and none under feed hold (#35)", async ({ page }) => {
        test.setTimeout(60_000);
        await boot(page, "/?perf&quality=2");
        const eras = await extents(page);
        await scrollTo(page, eras[ERA.undrd].top + 0.3 * (eras[ERA.undrd].bot - eras[ERA.undrd].top));
        const chips = () => page.evaluate(() => (window as unknown as { __pkEra: { chips: number } }).__pkEra.chips);
        await expect.poll(chips, { timeout: 4000 }).toBeGreaterThan(0);
        const s = (await hook(page))!;
        expect(s.cubes).toBe(0);
        expect(s.burst).toBe(0);
        const tool = await stateOf<{ cut: number; tool: { pass: number } }>(page, "undrd");
        expect(tool.tool.pass).toBe(Math.min(7, Math.floor(tool.cut * 8)));
        await pressToy(page, "undrd");
        await expect.poll(chips, { timeout: 4000 }).toBe(0);
      });

      test("h is the same at the same position, scrolled to from above and from below", async ({ page }) => {
        test.setTimeout(90_000);
        await boot(page);
        const eras = await extents(page);
        const vh = size.viewport.height;
        for (const j of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) {
          const at = await handOver(page, j, 0.4);
          await scrollTo(page, at - 1.2 * vh);
          await scrollTo(page, at);
          const down = (await hook(page))!;
          await scrollTo(page, at + 1.2 * vh);
          await scrollTo(page, at);
          const up = (await hook(page))!;
          expect(up.h).toEqual(down.h);
          expect(up.builds).toEqual(down.builds);
        }
        expect(eras).toHaveLength(9);
      });

      test("reduced motion: still frames, identical a second apart, at each era's peak and mid hand-over; no cubes", async ({ page }) => {
        test.setTimeout(90_000);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await boot(page);
        const hide = await page.addStyleTag({ content: "main *:not(.pk-era-stage), .pk-chrome, .pk-header, .pk-grain, [data-pk-perf] { visibility: hidden !important; }" });
        const eras = await extents(page);
        const vh = size.viewport.height;
        const peaks = Object.values(ERA).map((i) => (eras[i].top + eras[i].bot) / 2 - vh / 2);
        for (const y of [...peaks, ...(await Promise.all([1, 2, 3, 4, 5, 6, 7, 8, 9].map((j) => handOver(page, j))))]) {
          await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), Math.round(y));
          await page.waitForTimeout(900);
          // The screen with only the stage on it, not the canvas's own screenshot: below 900 px the canvas is part of the
          // page and taller than the screen, and Playwright would scroll it into view, which is a new position to draw.
          const stage = () => page.screenshot();
          const a = await stage();
          const frames = (await hook(page))!.frames;
          await page.waitForTimeout(1000);
          const b = await stage();
          expect(a.equals(b), `still at ${Math.round(y)}`).toBe(true);
          const s = (await hook(page))!;
          expect(s.frames).toBe(frames);
          expect(s.cubes).toBe(0);
          expect(s.burst).toBe(0);
        }
        await hide.evaluate((el) => (el as Element).remove());
        // The toys show their result at once, with no cubes: Spin wins with no burst.
        await page.locator("#era-gamesys").evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
        await expect.poll(async () => (await hook(page))!.loaded).toContain("gamesys");
        await pressToy(page, "gamesys");
        await expect.poll(async () => (await stateOf<Reels>(page, "gamesys")).wins).toBe(1);
        expect((await stateOf<Reels>(page, "gamesys")).line).toEqual([0, 0, 0]);
        expect((await hook(page))!.burst).toBe(0);
        // The relic rises at once; the car replaces the trainer at once, with no morph.
        await page.locator("#era-square-enix").evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
        await expect.poll(async () => (await hook(page))!.loaded).toContain("square-enix");
        await pressToy(page, "square-enix");
        await expect.poll(async () => (await stateOf<Quest>(page, "square-enix")).relic).toBe(1);
        await page.locator("#era-leo-burnett").evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
        await expect.poll(async () => (await hook(page))!.loaded).toContain("leo-burnett");
        await pressToy(page, "leo-burnett");
        await expect.poll(async () => (await stateOf<Table>(page, "leo-burnett")).product).toBe("car");
        expect((await stateOf<Table>(page, "leo-burnett")).morph).toBe(1);
        expect((await hook(page))!.cubes).toBe(0);
      });

      test("Gamesys: the reels always settle on three orange pixels, from scroll and from Spin", async ({ page }) => {
        await boot(page);
        const eras = await extents(page);
        const vh = size.viewport.height;
        const g = eras[ERA.gamesys];
        // Built by scroll, from above and from below.
        for (const from of [g.top - 2 * vh, g.bot + vh]) {
          await scrollTo(page, from);
          await scrollTo(page, g.top + 0.2 * vh);
          await expect.poll(async () => (await stateOf<Reels>(page, "gamesys"))?.pay, { timeout: 8000 }).toBe(1);
          expect((await stateOf<Reels>(page, "gamesys")).line).toEqual([0, 0, 0]);
        }
        // A scroll inside the era nudges the reels; they come back to the line.
        for (let i = 0; i < 6; i++) {
          await page.mouse.wheel(0, i % 2 ? -260 : 260);
          await page.waitForTimeout(40);
        }
        await expect.poll(async () => (await stateOf<Reels>(page, "gamesys")).pay, { timeout: 8000 }).toBe(1);
        expect((await stateOf<Reels>(page, "gamesys")).line).toEqual([0, 0, 0]);
        // Spin: the reels run, then settle on the line with the toy's win.
        await pressToy(page, "gamesys");
        await expect.poll(async () => (await stateOf<Reels>(page, "gamesys")).spin).toBeGreaterThanOrEqual(0);
        await expect.poll(async () => (await stateOf<Reels>(page, "gamesys")).wins, { timeout: 4000 }).toBe(1);
        await expect.poll(async () => (await stateOf<Reels>(page, "gamesys")).pay, { timeout: 8000 }).toBe(1);
        expect((await stateOf<Reels>(page, "gamesys")).line).toEqual([0, 0, 0]);
      });

      test("Gamesys: the win pays out in gold cubes from the toy only, all of them, gone in about two seconds", async ({ page }) => {
        // The win pays out at Q2 only. Firefox and WebKit have no GPU timer query, so their ladder judges the cadence alone,
        // and headless frame pacing (Firefox draws about 10 a second) earns a trial step to Q1: pin Q2 there.
        await boot(page, project() === "chrome-hic" ? "/?perf" : "/?perf&quality=2");
        const eras = await extents(page);
        const vh = size.viewport.height;
        const g = eras[ERA.gamesys];
        // Through the era and its hand-overs by scroll: no burst.
        for (let y = g.top - 1.5 * vh; y < g.bot + 0.5 * vh; y += 0.5 * vh) {
          await scrollTo(page, y);
          expect((await hook(page))!.burst).toBe(0);
        }
        await scrollTo(page, g.top + 0.2 * vh);
        await showToy(page, "gamesys");
        await page.locator("#toy-gamesys").focus();
        await page.keyboard.press("Enter");
        // Sample the burst on the page's own clock: its count, and how long it runs.
        const seen = await page.evaluate(
          () =>
            new Promise<{ max: number; start: number; end: number }>((resolve) => {
              const era = (window as unknown as { __pkEra: { burst: number } }).__pkEra;
              let max = 0;
              let start = -1;
              const t0 = performance.now();
              const tick = () => {
                const now = performance.now();
                const n = era.burst;
                if (n > 0 && start < 0) start = now;
                max = Math.max(max, n);
                if ((start >= 0 && n === 0) || now - t0 > 8000) resolve({ max, start: start - t0, end: now - t0 });
                else requestAnimationFrame(tick);
              };
              tick();
            }),
        );
        expect(seen.max).toBe(size.pool === POOL.wide ? BURST.wide : BURST.narrow);
        expect(seen.start).toBeGreaterThan(0);
        expect(seen.end - seen.start, `ran ${Math.round(seen.end - seen.start)} ms`).toBeLessThanOrEqual(2600);
        expect(seen.end - seen.start).toBeGreaterThanOrEqual(1200);
      });
    });
  }

  test("Gamesys: no win burst at Q1", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await boot(page, "/?perf&quality=1");
    const g = (await extents(page))[ERA.gamesys];
    await scrollTo(page, g.top + 0.2 * 900);
    await pressToy(page, "gamesys");
    await expect.poll(async () => (await stateOf<Reels>(page, "gamesys")).wins, { timeout: 4000 }).toBe(1);
    for (let i = 0; i < 10; i++) {
      expect((await hook(page))!.burst).toBe(0);
      await page.waitForTimeout(100);
    }
    expect((await stateOf<Reels>(page, "gamesys")).line).toEqual([0, 0, 0]);
  });

  for (const size of SIZES) {
    test.describe(`${size.name}, the new eras`, () => {
      test.use({ viewport: size.viewport });

      test("Square Enix: the plates press in order through the section, the relic rises as the third row enters, the bar levels up", async ({ page }) => {
        await boot(page);
        const vh = size.viewport.height;
        const q = (await extents(page))[ERA.squareEnix];
        await scrollTo(page, q.top - 0.1 * vh);
        await expect.poll(async () => (await hook(page))!.loaded).toContain("square-enix");
        await scrollTo(page, q.top - 0.1 * vh);
        const start = await stateOf<Quest>(page, "square-enix");
        expect(start.relic).toBe(0);
        expect(start.plates[6]).toBe(0);
        // The third row's top at the bottom of the screen: every plate down; a little further, the relic up.
        const third = await page.locator("#era-square-enix .pk-row").nth(2).evaluate((el) => el.getBoundingClientRect().top + scrollY);
        await scrollTo(page, third - vh + 4);
        const entered = await stateOf<Quest>(page, "square-enix");
        expect(entered.plates.every((v) => v === 1), `${entered.plates}`).toBe(true);
        expect(entered.rows).toBe(3);
        await scrollTo(page, q.bot - 0.6 * vh);
        expect((await stateOf<Quest>(page, "square-enix")).relic).toBe(1);
        // The experience bar in the header: three quests of four, the relic the fourth.
        expect(await page.locator(".pk-header .pk-xp i").evaluate((el) => el.style.width)).toBe("75%");
        // Built by scroll: back at the top, the plates are up again.
        await scrollTo(page, q.top - 0.1 * vh);
        expect((await stateOf<Quest>(page, "square-enix")).plates[6]).toBe(0);
      });

      test("Mobbit: the board calls A 027 at the top of the section and A 031 as the row enters", async ({ page }) => {
        await boot(page);
        const vh = size.viewport.height;
        const m = (await extents(page))[ERA.mobbit];
        await scrollTo(page, m.top - 0.4 * vh);
        await expect.poll(async () => (await hook(page))!.loaded).toContain("mobbit");
        await scrollTo(page, m.top - 0.4 * vh);
        expect((await stateOf<Board>(page, "mobbit")).serving).toBe(27);
        const row = await page.locator("#era-mobbit .pk-row").first().evaluate((el) => el.getBoundingClientRect().top + scrollY);
        await scrollTo(page, row - vh + 4);
        expect((await stateOf<Board>(page, "mobbit")).serving).toBe(31);
        await scrollTo(page, row - vh - 0.2 * vh);
        expect((await stateOf<Board>(page, "mobbit")).serving).toBeLessThan(31);
      });

      test("Leo Burnett: the table is square at every let-go and landing; the morph runs on the clock, runs back, and never in a hand-over", async ({ page }) => {
        await boot(page);
        const vh = size.viewport.height;
        const l = (await extents(page))[ERA.leo];
        await scrollTo(page, l.top - 0.8 * vh);
        await expect.poll(async () => (await hook(page))!.loaded).toContain("leo-burnett");
        // At the first and last cells' let-go and landing of both hand-overs touching the era: angle 0.
        for (const j of [ERA.leo, ERA.leo + 1])
          for (const at of [0.02, 0.3, 0.7, 0.98]) {
            await scrollTo(page, await handOver(page, j, at));
            expect((await hook(page))!.h[j]).toBeGreaterThan(0);
            expect((await hook(page))!.h[j]).toBeLessThan(1);
            expect((await stateOf<Table>(page, "leo-burnett")).angle, `hand-over ${j} at ${at}`).toBe(0);
          }
        // Mid hand-over the toy changes nothing on the stage: the pool flies, the product waits.
        await scrollTo(page, await handOver(page, ERA.leo, 0.5));
        await page.locator("#toy-leo-burnett").evaluate((el) => (el as HTMLButtonElement).click());
        await expect.poll(async () => (await stateOf<Table>(page, "leo-burnett")).target).toBe(1);
        for (let i = 0; i < 5; i++) {
          expect((await stateOf<Table>(page, "leo-burnett")).morph).toBe(0);
          expect((await hook(page))!.cubes).toBe(size.pool);
          await page.waitForTimeout(100);
        }
        // Landed and built, it runs: about 1.2 s on the page's clock, the product's cubes flying, none at rest.
        await scrollTo(page, l.top);
        await expect.poll(async () => (await stateOf<Table>(page, "leo-burnett")).morph, { timeout: 4000 }).toBe(1);
        await page.locator("#toy-leo-burnett").evaluate((el) => (el as HTMLButtonElement).click());
        const run = await page.evaluate(
          () =>
            new Promise<{ ms: number; cubes: number }>((resolve) => {
              const era = (window as unknown as { __pkEra: { cubes: number; state(id: string): { morph: number } } }).__pkEra;
              const t0 = performance.now();
              let cubes = 0;
              const tick = () => {
                cubes = Math.max(cubes, era.cubes);
                if (era.state("leo-burnett").morph <= 0 || performance.now() - t0 > 5000) resolve({ ms: performance.now() - t0, cubes });
                else requestAnimationFrame(tick);
              };
              tick();
            }),
        );
        expect(run.ms, `ran ${Math.round(run.ms)} ms`).toBeGreaterThan(1000);
        expect(run.ms).toBeLessThan(1700);
        // The product is its own share of the pool (144, or 28 below 900 px: the turntable is matter too).
        expect(run.cubes).toBeGreaterThan(size.pool / 4);
        expect((await hook(page))!.cubes).toBe(0);
        // Pressed again mid-way, it runs back.
        await page.locator("#toy-leo-burnett").evaluate((el) => (el as HTMLButtonElement).click());
        await expect.poll(async () => (await stateOf<Table>(page, "leo-burnett")).morph).toBeGreaterThan(0.2);
        await page.locator("#toy-leo-burnett").evaluate((el) => (el as HTMLButtonElement).click());
        const peak = (await stateOf<Table>(page, "leo-burnett")).morph;
        await expect.poll(async () => (await stateOf<Table>(page, "leo-burnett")).morph, { timeout: 3000 }).toBe(0);
        expect(peak).toBeLessThan(1);
        expect((await stateOf<Table>(page, "leo-burnett")).product).toBe("trainer");
      });

      test("Pkage: the cubes turn to their artists through the section and face front at every let-go and landing", async ({ page }) => {
        test.setTimeout(90_000);
        await boot(page);
        const vh = size.viewport.height;
        const k = (await extents(page))[ERA.pkage];
        await scrollTo(page, k.top);
        await expect.poll(async () => (await hook(page))!.loaded).toContain("pkage");
        type Deck = { shown: number[]; pads: number[] };
        // Through the section the cubes turn one after another, and turn back before the next era.
        await scrollTo(page, k.top + 0.7 * (k.bot - k.top) - vh / 2);
        await expect.poll(async () => Math.min(...(await stateOf<Deck>(page, "pkage")).shown), { timeout: 4000 }).toBe(1);
        for (const j of [ERA.pkage, ERA.pkage + 1])
          for (const at of [0.05, 0.3, 0.5, 0.7, 0.95]) {
            await scrollTo(page, await handOver(page, j, at));
            expect(Math.max(...(await stateOf<Deck>(page, "pkage")).shown), `hand-over ${j} at ${at}`).toBe(0);
          }
        // Back at the section's top (no hand-over in flight), they show what the scroll shows there: the first cubes have
        // turned to their artists, and the top cube, the last to turn, still faces front.
        await scrollTo(page, k.top);
        await expect.poll(async () => (await stateOf<Deck>(page, "pkage")).shown[0], { timeout: 6000 }).toBe(1);
        expect((await stateOf<Deck>(page, "pkage")).shown[13]).toBe(0);
      });

      test("Pkage: no pad flashes more than three times in any second, at the peak (WCAG 2.3.1)", async ({ page }) => {
        test.setTimeout(60_000);
        await boot(page);
        const k = (await extents(page))[ERA.pkage];
        await scrollTo(page, k.top);
        await expect.poll(async () => (await hook(page))!.loaded).toContain("pkage");
        // Every frame for 3 s (the browser's own frames; the stage's own rate here, which may be under 60 a second, so
        // the 60 fps bound itself is proven on the beat's function in pkage.test.ts), each pad's light as drawn.
        const capture = () =>
          page.evaluate(
            () =>
              new Promise<{ t: number; pads: number[] }[]>((resolve) => {
                const era = (window as unknown as { __pkEra: { state(id: string): { pads: number[] } } }).__pkEra;
                const out: { t: number; pads: number[] }[] = [];
                const t0 = performance.now();
                const step = () => {
                  out.push({ t: performance.now() - t0, pads: era.state("pkage").pads });
                  if (performance.now() - t0 < 3000) requestAnimationFrame(step);
                  else resolve(out);
                };
                requestAnimationFrame(step);
              }),
          );
        const worst = (frames: { t: number; pads: number[] }[]) => {
          let most = 0;
          for (let i = 0; i < 9; i++) {
            const at: number[] = [];
            let armed = true;
            for (const f of frames) {
              if (armed && f.pads[i] >= 0.5) {
                at.push(f.t);
                armed = false;
              } else if (f.pads[i] < 0.3) armed = true;
            }
            for (const a of at) most = Math.max(most, at.filter((b) => b >= a && b < a + 1000).length);
          }
          return most;
        };
        const peak = await capture();
        expect(peak.length).toBeGreaterThan(20);
        expect(worst(peak)).toBeLessThanOrEqual(3);
        // The beat runs: the kick lights the centre pad well above its rest.
        expect(Math.max(...peak.map((f) => f.pads[4]))).toBeGreaterThan(0.3);
      });

      test("Novabase: the tiles complete by scroll, Next lesson completes one more, and the chart is drawn once it is built", async ({ page }) => {
        test.setTimeout(60_000);
        await boot(page);
        const vh = size.viewport.height;
        const n = (await extents(page))[ERA.novabase];
        type Course = { modules: number; tiles: number; chart: number };
        await scrollTo(page, n.top - 0.2 * vh);
        await expect.poll(async () => (await hook(page))!.loaded).toContain("novabase");
        await scrollTo(page, n.top - 0.2 * vh);
        const top = await stateOf<Course>(page, "novabase");
        expect(top.modules).toBe(3);
        await scrollTo(page, n.top + 0.5 * (n.bot - n.top) - vh / 2);
        const mid = await stateOf<Course>(page, "novabase");
        expect(mid.tiles).toBeGreaterThan(top.tiles);
        expect(mid.chart).toBe(1);
        await scrollTo(page, n.top - 0.2 * vh);
        const before = (await stateOf<Course>(page, "novabase")).tiles;
        for (let i = 0; i < 9; i++) await page.locator("#toy-novabase").evaluate((el) => (el as HTMLButtonElement).click());
        await expect.poll(async () => (await stateOf<Course>(page, "novabase")).modules).toBe(12);
        await expect.poll(async () => (await stateOf<Course>(page, "novabase")).tiles).toBe(9);
        expect(before).toBeLessThan(9);
        await expect(page.locator("#toy-novabase-status")).toHaveText("Novabase: Module 12 of 12 complete. Course complete."); // the era name is the status line's sr-only lead-in
      });

      test("what stands on the floor is gone while a hand-over touching its era is in flight", async ({ page }) => {
        await boot(page);
        const visible = (sel: string) => page.locator(sel).evaluateAll((els) => els.filter((el) => getComputedStyle(el).visibility === "visible").length);
        // Square Enix's party is traced with the dais, and climbs on only once it is built.
        for (const j of [ERA.squareEnix, ERA.squareEnix + 1]) {
          await scrollTo(page, await handOver(page, j, 0.5));
          expect((await stateOf<{ heroes: number }>(page, "square-enix")).heroes, `heroes mid hand-over ${j}`).toBe(0);
        }
        for (const j of [ERA.leo, ERA.leo + 1]) {
          await scrollTo(page, await handOver(page, j, 0.5));
          expect(await visible(".pk-sticker"), `stickers mid hand-over ${j}`).toBe(0);
        }
        const q = (await extents(page))[ERA.squareEnix];
        await scrollTo(page, q.top);
        expect((await stateOf<{ heroes: number }>(page, "square-enix")).heroes).toBe(1);
      });
    });
  }

  test("the toys' stage visuals answer Enter, Space, click and tap", async ({ browser }) => {
    test.setTimeout(120_000);
    for (const touch of [false, true]) {
      const context = await browser.newContext(touch ? { hasTouch: true, viewport: { width: 390, height: 844 } } : { viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      await page.route(/umami\.undrd\.app/, (route) => route.abort());
      await page.addInitScript(() => sessionStorage.setItem("pk-intro", "1"));
      await boot(page, "/?perf#era-ledger");
      const press = async (id: string, how: "Enter" | "Space" | "click" | "tap") => {
        const b = page.locator(`#toy-${id}`);
        // On a phone the toy takes a tap only with its scene on screen: bring the slot in, as a visitor's scroll would.
        if (page.viewportSize()!.width < 900) await showToy(page, id);
        else await b.scrollIntoViewIfNeeded();
        await expect(b).toBeEnabled();
        if (how === "click") await b.click();
        else if (how === "tap") {
          // A finger's tap where the button is: Playwright's tap() first scrolls the button into view again, and in
          // Firefox that left the slot partly off screen, where the toy takes no tap (eras.css), so it waited for ever.
          const box = (await b.boundingBox())!;
          await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
        }
        else {
          await b.focus();
          await page.keyboard.press(how === "Space" ? " " : "Enter");
        }
      };
      const ways = touch ? (["tap"] as const) : (["Enter", "Space", "click"] as const);
      // Ledger: the ring fills on the device, then a tick and a block on the chain.
      await expect.poll(async () => (await hook(page))!.loaded).toContain("ledger");
      let blocks = 0;
      for (const how of ways) {
        await press("ledger", how);
        await expect.poll(async () => (await stateOf<{ blocks: number }>(page, "ledger")).blocks, { message: `ledger ${how}`, timeout: 4000 }).toBe(++blocks);
        expect((await stateOf<{ ok: number }>(page, "ledger")).ok).toBeGreaterThan(0);
        await page.waitForTimeout(150);
      }
      // Gamesys: the reels spin and settle with a win.
      await page.locator("#era-gamesys").evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
      await expect.poll(async () => (await hook(page))!.loaded).toContain("gamesys");
      let wins = 0;
      for (const how of ways) {
        await press("gamesys", how);
        await expect.poll(async () => (await stateOf<Reels>(page, "gamesys")).wins, { message: `gamesys ${how}`, timeout: 4000 }).toBe(++wins);
      }
      // Square Enix: the plates press in order and the relic rises; pressed again, the plates reset.
      await page.locator("#era-square-enix").evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
      await expect.poll(async () => (await hook(page))!.loaded).toContain("square-enix");
      let raised = false;
      for (const how of ways) {
        await press("square-enix", how);
        raised = !raised;
        await expect.poll(async () => (await stateOf<Quest>(page, "square-enix")).raised, { message: `square-enix ${how}` }).toBe(raised);
        if (raised) await expect.poll(async () => (await stateOf<Quest>(page, "square-enix")).relic, { message: `relic ${how}`, timeout: 4000 }).toBe(1);
        else await expect.poll(async () => Math.min(...(await stateOf<Quest>(page, "square-enix")).plates), { timeout: 4000 }).toBeLessThan(1);
      }
      // Gamesys again is above; Mobbit: the kiosk prints and the board calls the new number.
      await page.locator("#era-mobbit").evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
      await expect.poll(async () => (await hook(page))!.loaded).toContain("mobbit");
      let taken = 0;
      for (const how of ways) {
        await press("mobbit", how);
        taken++;
        await expect.poll(async () => (await stateOf<Board>(page, "mobbit")).taken, { message: `mobbit ${how}` }).toBe(taken);
        await expect.poll(async () => (await stateOf<Board>(page, "mobbit")).shown, { message: `mobbit board ${how}` }).toBe(31 + taken);
      }
      // Leo Burnett: the product morphs, trainer to car and back.
      await page.locator("#era-leo-burnett").evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
      await expect.poll(async () => (await hook(page))!.loaded).toContain("leo-burnett");
      let car = false;
      for (const how of ways) {
        await press("leo-burnett", how);
        car = !car;
        await expect.poll(async () => (await stateOf<Table>(page, "leo-burnett")).morph, { message: `leo-burnett ${how}`, timeout: 4000 }).toBe(car ? 1 : 0);
        expect((await stateOf<Table>(page, "leo-burnett")).product).toBe(car ? "car" : "trainer");
      }
      // Nutri-Ventures: they jump.
      await page.locator("#era-nutri-ventures").evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
      await expect.poll(async () => (await hook(page))!.loaded).toContain("nutri-ventures");
      await page.waitForTimeout(1500);
      for (const how of ways) {
        await press("nutri-ventures", how);
        await expect.poll(async () => Math.max(...(await stateOf<{ hops: number[] }>(page, "nutri-ventures")).hops), { message: `nutri ${how}`, timeout: 4000 }).toBeGreaterThan(0);
        await expect.poll(async () => Math.max(...(await stateOf<{ hops: number[] }>(page, "nutri-ventures")).hops), { timeout: 4000 }).toBe(0);
      }
      await context.close();
    }
  });

  // Below 900 px the toy sits right under the slot, so a thumb can press it as soon as it comes up from the bottom edge:
  // the build is up by then, and the press shows its result at once (r2: it waited for a build only scroll could bring).
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 820, height: 1180 },
  ]) {
    test.describe(`Leo Burnett's toy at ${viewport.width}`, () => {
      test.use({ viewport, hasTouch: true });

      test("pressed as it comes into view (its bottom 16 px above the screen's), the car arrives at once, stickers on", async ({ page }) => {
        await boot(page);
        // Layout positions (offsetTop), not boxes: the toy's row rises into place as it enters (`.reveal`).
        const at = await page.evaluate(() => {
          const top = (el: HTMLElement) => {
            let y = 0;
            for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) y += e.offsetTop;
            return y;
          };
          const toy = document.getElementById("toy-leo-burnett")!;
          const slot = document.querySelector<HTMLElement>("[data-slot='leo-burnett']")!;
          return { toy: top(toy) + toy.offsetHeight, slot: top(slot) + slot.offsetHeight };
        });
        await scrollTo(page, at.toy - viewport.height * 1.5);
        await expect.poll(async () => (await hook(page))!.loaded, { timeout: 8000 }).toContain("leo-burnett");
        const y = at.toy - viewport.height + 16;
        await scrollTo(page, y);
        // The slot wholly on screen, no hand-over touching the era in flight, the stickers on.
        expect(at.slot - y).toBeLessThanOrEqual(viewport.height);
        const { h } = (await hook(page))!;
        expect([h[ERA.leo], h[ERA.leo + 1]]).toEqual([1, 0]);
        const rest = await stateOf<Table>(page, "leo-burnett");
        expect(rest).toMatchObject({ morph: 0, product: "trainer" });
        expect(rest.stickers).toBeGreaterThan(0.5);
        // Pressed, it starts at once and runs on the clock to the car.
        await page.locator("#toy-leo-burnett").evaluate((el) => (el as HTMLButtonElement).click());
        const run = await page.evaluate(
          () =>
            new Promise<{ start: number; car: number }>((resolve) => {
              const era = (window as unknown as { __pkEra: { state(id: string): { morph: number } } }).__pkEra;
              const t0 = performance.now();
              let start = -1;
              const tick = () => {
                const { morph } = era.state("leo-burnett");
                const t = performance.now() - t0;
                if (start < 0 && morph > 0) start = t;
                if (morph >= 1 || t > 4000) resolve({ start, car: morph >= 1 ? t : -1 });
                else requestAnimationFrame(tick);
              };
              tick();
            }),
        );
        expect(run.start, `started after ${Math.round(run.start)} ms`).toBeGreaterThanOrEqual(0);
        expect(run.start).toBeLessThan(400);
        expect(run.car, `the car after ${Math.round(run.car)} ms`).toBeGreaterThan(0);
        expect(run.car).toBeLessThan(2000);
        expect(await stateOf<Table>(page, "leo-burnett")).toMatchObject({ product: "car", stickers: 1 });
      });
    });
  }

  test("a light era drops its CSS ground once the stage has drawn it, and takes it back when the stage stops", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await boot(page);
    const els = ["#era-nutri-ventures", '.pk-corridor[data-ramp="dawn"][data-ramp-era="nutri-ventures"]', '.pk-corridor[data-ramp="dusk"][data-ramp-era="nutri-ventures"]'];
    const drawn = () => Promise.all(els.map((sel) => page.locator(sel).evaluate((el) => el.hasAttribute("data-drawn"))));
    expect(await drawn()).toEqual([false, false, false]);
    const n = (await extents(page))[ERA.nutri];
    await scrollTo(page, n.top + 100);
    expect(await drawn()).toEqual([true, true, true]);
    expect(await page.locator(els[0]).evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
    expect(await page.locator(els[1]).evaluate((el) => getComputedStyle(el).backgroundImage)).toBe("none");
    // The stage draws the light ground itself: with the page hidden, what is under the section is the era's ground.
    const hide = await page.addStyleTag({ content: "main *:not(.pk-era-stage), .pk-chrome, .pk-header, .pk-grain, [data-pk-perf] { visibility: hidden !important; }" });
    const { data } = await sharp(await page.screenshot({ clip: { x: 300, y: 300, width: 200, height: 200 } })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    await hide.evaluate((el) => (el as Element).remove());
    const mean = [0, 1, 2].map((k) => data.filter((_, i) => i % 3 === k).reduce((a, v) => a + v, 0) / (data.length / 3));
    expect(mean[0], `${mean}`).toBeGreaterThan(220);
    expect(mean[1], `${mean}`).toBeGreaterThan(200);
    // Off Work, the stage stops drawing: the CSS grounds come back.
    await page.locator("#roles").evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
    await expect.poll(drawn).toEqual([false, false, false]);
  });

  test("the hero join: the cube's canvas hides once the hero is gone, and its floor adds nothing over Work", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await boot(page);
    const hero = await page.locator("#top").evaluate((el) => el.getBoundingClientRect().height);
    const cube = page.locator("canvas.pk-stage");
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), Math.round(hero * 0.95));
    await expect.poll(() => cube.evaluate((el) => getComputedStyle(el).visibility)).toBe("hidden");
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await expect.poll(() => cube.evaluate((el) => getComputedStyle(el).visibility)).toBe("visible");
    // With 15% of the hero left, compare Work's first screen with and without the cube's canvas: no second floor.
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), Math.round(hero * 0.85));
    await page.waitForTimeout(1200);
    const clip = { x: 0, y: Math.round(hero * 0.15) + 20, width: 1440, height: 900 - Math.round(hero * 0.15) - 40 };
    const lumOf = async (png: Buffer) => {
      const { data } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      let sum = 0;
      for (let i = 0; i < data.length; i += 3) sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      return sum / (data.length / 3);
    };
    const freeze = await page.addStyleTag({ content: ".pk-grain, [data-pk-perf] { visibility: hidden !important; }" });
    const withCube = await lumOf(await page.screenshot({ clip }));
    const hidden = await page.addStyleTag({ content: "canvas.pk-stage { visibility: hidden !important; }" });
    await page.waitForTimeout(200);
    const without = await lumOf(await page.screenshot({ clip }));
    expect(Math.abs(withCube - without), `${withCube} against ${without}`).toBeLessThan(1);
    await hidden.evaluate((el) => (el as Element).remove());
    await freeze.evaluate((el) => (el as Element).remove());
  });

  for (const [tier, row] of [["hic", UNDRD_ROW], ["overlay", UNDRD_ROW], ["overlay", NUTRI_ROW]] as const) {
    test(`a kill from the ${row} row and Back (${tier}): scroll restored, the era drawn before the page shows`, async ({ page }) => {
      test.skip(tier === "hic" && project() !== "chrome-hic", "the hic tier needs html-in-canvas (texElementImage2D), which Firefox and WebKit lack");
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.addInitScript(() => {
        const w = window as unknown as { __shown: { drawn: boolean; stage?: string; light: string }[] };
        w.__shown = [];
        document.addEventListener("DOMContentLoaded", () => {
          new MutationObserver(() => {
            if (document.documentElement.dataset.transition || location.pathname !== "/") return;
            const c = document.querySelector<HTMLElement>("canvas.pk-era-stage");
            // A light era shows either its own CSS ground or the stage's, never the dark canvas behind a bare section.
            const light = document.querySelector<HTMLElement>("#era-nutri-ventures");
            const ground = light ? getComputedStyle(light).backgroundColor : "";
            w.__shown.push({ drawn: c?.dataset.drawn !== undefined, stage: c?.dataset.stage, light: light?.hasAttribute("data-drawn") ? "stage" : ground });
          }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-transition"] });
        });
      });
      await boot(page, tier === "hic" ? `/?perf#project-${row}` : `/?perf&tier=overlay#project-${row}`);
      await expect(page.locator("html")).toHaveAttribute("data-enhancer", tier);
      await page.waitForTimeout(800);
      // The hic stage copies the era canvas into its snapshot: its buffer is kept there, and only there.
      const kept = await page.locator("canvas.pk-era-stage").evaluate((c: HTMLCanvasElement) => c.getContext("webgl2")?.getContextAttributes()?.preserveDrawingBuffer);
      expect(kept).toBe(tier === "hic");
      const before = await page.evaluate(() => scrollY);
      const era = row === NUTRI_ROW ? "#era-nutri-ventures" : "#era-undrd";
      // The state the stage gives the era's rows from its build (`data-built`: the page that returns has no `?perf`, so
      // no hook to read the build from).
      await expect(page.locator(era)).toHaveAttribute("data-built", "1");
      await page.locator(`#project-${row} h4 a`).click();
      await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
      await expect(page.locator("html")).not.toHaveAttribute("data-transition", /.+/);
      await page.waitForTimeout(400);
      // From here on, every state the stage gives an era's rows (`data-built`), by section.
      await page.evaluate(() => {
        const w = window as unknown as { __built: string[] };
        w.__built = [];
        new MutationObserver((records) => {
          for (const r of records) w.__built.push(`${(r.target as HTMLElement).id}=${(r.target as HTMLElement).dataset.built ?? ""}`);
        }).observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ["data-built"] });
      });
      // The panel's back link (a pinned tier keeps its `?tier=` on it).
      await page.locator("main a[data-transition-link]:is([href='/'], [href^='/?'])").first().click();
      await expect(page.locator("#work")).toBeAttached();
      await expect(page.locator("html")).not.toHaveAttribute("data-transition", /.+/, { timeout: 8000 });
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
      expect(Math.abs((await page.evaluate(() => scrollY)) - before)).toBeLessThanOrEqual(2);
      const shown = await page.evaluate(() => (window as unknown as { __shown: { drawn: boolean; light: string }[] }).__shown);
      expect(shown.length, "the page was shown").toBeGreaterThan(0);
      expect(shown[shown.length - 1].drawn, "the era canvas had drawn when the page showed").toBe(true);
      if (row === NUTRI_ROW) expect(["stage", "rgb(255, 243, 214)"], "the light era's ground when the page showed").toContain(shown[shown.length - 1].light);
      // The era is settled where it was (its build, a function of the scroll, drives its type accents): nothing replays.
      // The stage starts before the scroll is back, and must not take the rows' accents through 0 on the way.
      await expect(page.locator(era)).toHaveAttribute("data-built", "1");
      await page.waitForTimeout(400);
      const built = await page.evaluate(() => (window as unknown as { __built: string[] }).__built);
      expect(built, "the era's rows were given their state").toContain(`${era.slice(1)}=1`);
      expect(built, "the era's rows never went unbuilt").not.toContain(`${era.slice(1)}=0`);
    });
  }

  /** Stretches of Work the sampler walks: where it starts and ends, in the document, from the eras' extents. */
  const STRETCHES = [
    { name: "the hero join, Undrd and its two hand-overs", from: (work: number, _: Extent[], vh: number) => work - 0.6 * vh, to: (_: number, e: Extent[]) => e[ERA.ledger].top },
    {
      name: "Ledger, Square Enix, Gamesys and Nutri-Ventures, with the dawn and the dusk",
      from: (_: number, e: Extent[]) => e[ERA.ledger].top,
      to: (_: number, e: Extent[]) => e[ERA.mobbit].top,
    },
    {
      name: "Mobbit, Leo Burnett, Pkage and Novabase, to the end of Work",
      from: (_: number, e: Extent[]) => e[ERA.mobbit].top,
      to: (_: number, __: Extent[], vh: number, end: number) => end - vh,
    },
  ];
  for (const size of SIZES) for (const stretch of STRETCHES) {
    test(`rendered-pixel contrast through ${stretch.name} at ${size.name}`, async ({ page }) => {
      test.setTimeout(600_000);
      await page.setViewportSize(size.viewport);
      await boot(page);
      const vh = size.viewport.height;
      const [work, end] = await page.locator("#work").evaluate((el) => [el.getBoundingClientRect().top + scrollY, el.getBoundingClientRect().bottom + scrollY]);
      const eras = await extents(page);
      const from = stretch.from(work, eras, vh);
      const to = stretch.to(work, eras, vh, end);
      // Colours are read off the page and then hidden for the capture: nothing may be mid-transition between the two.
      await page.addStyleTag({ content: "*, *::before, *::after { transition: none !important; }" });
      const worst: { ratio: number; at: number; text: string }[] = [];
      let boxes = 0;
      for (let y = from; y <= to; y += 0.07 * vh) {
        await scrollTo(page, y);
        const texts = await page.evaluate(() => {
          const out: { x: number; y: number; w: number; h: number; c: number[]; large: boolean; text: string }[] = [];
          // The header's bottom, measured (80px; a fixed 84 once read the header's own ground as the page's, when the
          // header was 88px below 900px), and 4px more.
          const top = document.querySelector(".pk-header")!.getBoundingClientRect().bottom + 4;
          const walker = document.createTreeWalker(document.querySelector("#work")!, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            const t = n.textContent?.trim();
            const el = n.parentElement;
            if (!t || !el || el.closest("[aria-hidden='true']")) continue;
            // Visually hidden text (sr-only) lays out its glyphs outside a 1 px box: nothing to see.
            const own = el.getBoundingClientRect();
            if (own.width < 2 || own.height < 2) continue;
            let alpha = 1;
            for (let e: Element | null = el; e; e = e.parentElement) alpha *= Number(getComputedStyle(e).opacity);
            if (alpha < 0.99) continue;
            const range = document.createRange();
            range.selectNodeContents(n);
            const r = range.getBoundingClientRect();
            // Below the header, everywhere: no scene band, and no mask, hides any of an era's text (#28 m1).
            if (r.width < 2 || r.height < 2 || r.bottom < top || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
            const cs = getComputedStyle(el);
            const m = /rgba?\(([^)]+)\)/.exec(cs.color);
            if (!m) continue;
            const c = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
            const size = parseFloat(cs.fontSize);
            const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
            out.push({ x: Math.max(0, r.left), y: Math.max(top, r.top), w: Math.min(innerWidth, r.right) - Math.max(0, r.left), h: Math.min(innerHeight, r.bottom) - Math.max(top, r.top), c, large, text: `${t.slice(0, 24)} [${el.className}] ${cs.color} @${Math.round(r.left)},${Math.round(r.top)}` });
          }
          return out;
        });
        const hide = await page.addStyleTag({ content: "#work, #work * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; } [data-pk-perf] { visibility: hidden !important; }" });
        const { data, info } = await sharp(await page.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
        await hide.evaluate((el) => (el as Element).remove());
        const scale = info.width / size.viewport.width;
        const lin = (v: number) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        const L = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
        for (const t of texts) {
          const a = t.c[3] ?? 1;
          const ratios: number[] = [];
          for (let py = Math.floor(t.y * scale); py < (t.y + t.h) * scale; py += 3) {
            for (let px = Math.floor(t.x * scale); px < (t.x + t.w) * scale; px += 3) {
              const i = (py * info.width + px) * 3;
              const bg = [data[i], data[i + 1], data[i + 2]];
              const fg = t.c.slice(0, 3).map((v, k) => v * a + bg[k] * (1 - a));
              const l1 = L(fg[0], fg[1], fg[2]);
              const l2 = L(bg[0], bg[1], bg[2]);
              ratios.push((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05));
            }
          }
          if (!ratios.length) continue;
          ratios.sort((p, q) => p - q);
          const p5 = ratios[Math.floor(ratios.length * 0.05)];
          boxes++;
          if (p5 < (t.large ? 3 : 4.5)) worst.push({ ratio: +p5.toFixed(2), at: Math.round(y), text: t.text });
        }
      }
      expect(boxes).toBeGreaterThan(100);
      expect(worst).toEqual([]);
    });
  }
});

test.describe("phones: each scene stands in its slot and scrolls with it (#28 m1)", () => {
  test.skip(() => !["chrome-hic", "firefox", "webkit"].includes(project()), "WebGL tiers: chrome-hic, firefox and webkit");
  test.use({ viewport: { width: 390, height: 844 } });

  type Box = { top: number; bottom: number; left: number; right: number };
  /** The era's slot, the stage's anchor and its object's box on screen, once three readings 250 ms apart agree. */
  const steady = async (page: Page, id: string) => {
    let last = "";
    let agreed = 0;
    let out: { slot: Box; anchor: Box | null; b: Box | null } | null = null;
    await expect
      .poll(
        async () => {
          out = await page.evaluate((era) => {
            const s = document.querySelector(`#era-${era} > [data-slot]`)!.getBoundingClientRect();
            const e = (window as unknown as { __pkEra: { anchor: { top: number; left: number; width: number; height: number } | null; bounds(): Box | null } }).__pkEra;
            const a = e.anchor;
            return { slot: { top: s.top, bottom: s.bottom, left: s.left, right: s.right }, anchor: a && { top: a.top, bottom: a.top + a.height, left: a.left, right: a.left + a.width }, b: e.bounds() };
          }, id);
          const now = JSON.stringify(out);
          agreed = now === last ? agreed + 1 : 0;
          last = now;
          return agreed >= 2;
        },
        { intervals: [250], timeout: 10_000 },
      )
      .toBe(true);
    return out!;
  };

  test("each era's object stands inside its slot and moves one for one with the page", async ({ page }) => {
    test.setTimeout(180_000);
    await boot(page, project() === "chrome-hic" ? "/?perf" : "/?perf&quality=2");
    for (const id of MODULES) {
      const top = await page.locator(`#era-${id}`).evaluate((el) => el.getBoundingClientRect().top + scrollY);
      // Past the deep link's landing, at the era's full build: its pose no longer moves with the scroll.
      await scrollTo(page, top - 96 + 120);
      const a = await steady(page, id);
      expect(a.anchor, id).not.toBeNull();
      for (const k of ["top", "bottom", "left", "right"] as const) expect(Math.abs(a.anchor![k] - a.slot[k]), `${id} anchor ${k}`).toBeLessThanOrEqual(1);
      expect(a.b, id).not.toBeNull();
      expect(a.b!.top, `${id} top`).toBeGreaterThanOrEqual(a.slot.top - 1);
      expect(a.b!.bottom, `${id} bottom`).toBeLessThanOrEqual(a.slot.bottom + 1);
      // Across, the box is the object's voxel cut, a little coarser than the model drawn: centred, and within a tenth.
      const w = a.slot.right - a.slot.left;
      expect(Math.abs((a.b!.left + a.b!.right) / 2 - (a.slot.left + a.slot.right) / 2), `${id} centre`).toBeLessThanOrEqual(w / 6);
      expect(a.b!.left, `${id} left`).toBeGreaterThanOrEqual(a.slot.left - w / 10);
      expect(a.b!.right, `${id} right`).toBeLessThanOrEqual(a.slot.right + w / 10);
      await scrollTo(page, top - 96 + 200);
      const b = await steady(page, id);
      expect(b.slot.top - a.slot.top, id).toBeCloseTo(-80, 0);
      for (const k of ["top", "bottom"] as const) expect(Math.abs(b.b![k] - a.b![k] - (b.slot.top - a.slot.top)), `${id} ${k} moved with the page`).toBeLessThanOrEqual(1);
      for (const k of ["left", "right"] as const) expect(Math.abs(b.b![k] - a.b![k]), `${id} ${k} held`).toBeLessThanOrEqual(1);
    }
  });

  for (const motion of ["no-preference", "reduce"] as const) {
    test(`the hero's cube stands inside its slot and moves with the page (${motion})`, async ({ browser }) => {
      const context = await browser.newContext({ reducedMotion: motion, viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      await page.route(/umami\.undrd\.app/, (route) => route.abort());
      await page.addInitScript(() => sessionStorage.setItem("pk-intro", "1"));
      await boot(page, project() === "chrome-hic" ? "/?perf" : "/?perf&quality=2");
      // Read in one frame: the slot, and the cube as the cube's canvas last drew it (it bobs while it moves, by under 4 px).
      const read = () =>
        page.evaluate(
          () =>
            new Promise<{ slot: Box; cube: Box | null }>((done) =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() => {
                  const s = document.querySelector("#top [data-slot='hero']")!.getBoundingClientRect();
                  const c = (window as unknown as { __pkScene: { bounds(): Box | null } }).__pkScene.bounds();
                  done({ slot: { top: s.top, bottom: s.bottom, left: s.left, right: s.right }, cube: c && { top: c.top * innerHeight, bottom: c.bottom * innerHeight, left: c.left * innerWidth, right: c.right * innerWidth } });
                }),
              ),
            ),
        );
      const bob = motion === "reduce" ? 1 : 4;
      const at = async (y: number) => {
        await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);
        await page.waitForTimeout(500);
        return read();
      };
      const a = await at(0);
      expect(a.cube).not.toBeNull();
      expect(a.cube!.top).toBeGreaterThanOrEqual(a.slot.top - 1);
      expect(a.cube!.bottom).toBeLessThanOrEqual(a.slot.bottom + 1);
      expect(a.cube!.left).toBeGreaterThanOrEqual(a.slot.left - 1);
      expect(a.cube!.right).toBeLessThanOrEqual(a.slot.right + 1);
      // Still the cube's canvas's, before its hand-off: the picture moves with the slot, still or not.
      const b = await at(24);
      expect(b.slot.top - a.slot.top).toBeCloseTo(-24, 0);
      for (const k of ["top", "bottom"] as const) expect(Math.abs(b.cube![k] - a.cube![k] + 24), k).toBeLessThanOrEqual(bob);
      for (const k of ["left", "right"] as const) expect(Math.abs(b.cube![k] - a.cube![k]), k).toBeLessThanOrEqual(1);
      await context.close();
    });
  }

  test("a hand-over's cubes rise into their slot from under the screen, never down from the top, and its floor stands in the slot all through", async ({ page }) => {
    test.skip(project() !== "chrome-hic", "one WebGL tier is enough: the anchor is the director's, the same in every engine");
    test.setTimeout(240_000);
    await boot(page);
    const vh = await page.evaluate(() => innerHeight);
    // Pair j hands over from era j to era j + 1 (1-based): its cloud lands in MODULES[j]'s slot.
    for (let j = 1; j < MODULES.length; j++) {
      const id = MODULES[j];
      const top = await page.locator(`#era-${id} > [data-slot]`).evaluate((el) => el.getBoundingClientRect().top + scrollY);
      const seen: { h: number; anchor: number; cloud: number; slot: number; edge: number }[] = [];
      const ahead: { anchor: number; slot: number }[] = [];
      for (let y = top - 1.5 * vh; y < top + vh; y += 40) {
        await scrollTo(page, y);
        const s = await page.evaluate(
          ([pair, era, before]) => {
            const e = (window as unknown as { __pkEra: { h: number[]; anchor: { top: number } | null; cloud: { top: number } | null } }).__pkEra;
            const slot = document.querySelector(`#era-${era} > [data-slot]`)!.getBoundingClientRect().top;
            const gone = document.querySelector(`#era-${before} > [data-slot]`)!.getBoundingClientRect().bottom < 0;
            // The canvas's foot on screen: a slot below it stands just past it, one in its margin where it is.
            const edge = document.querySelector("canvas.pk-era-stage")!.getBoundingClientRect().bottom + 8;
            return { h: e.h[pair], anchor: e.anchor?.top ?? NaN, cloud: e.cloud?.top ?? NaN, slot, gone, edge };
          },
          [j, id, MODULES[j - 1]] as const,
        );
        if (s.h > 0 && s.h < 1) seen.push(s);
        else if (s.h === 0 && s.gone && s.slot < vh) ahead.push(s);
        if (s.h >= 1) break;
      }
      // Before its hand-over, once the era before has gone and this slot is on screen, its floor already stands in it.
      expect(ahead.length, `${id}: frames with its slot on screen ahead of its hand-over`).toBeGreaterThan(0);
      for (const s of ahead) expect(Math.abs(s.anchor - s.slot), `${id} ahead of its hand-over: floor`).toBeLessThanOrEqual(1);
      expect(seen.length, `${id}: frames in flight`).toBeGreaterThan(2);
      for (const s of seen) {
        const at = `${id} at h ${s.h.toFixed(2)}`;
        // The floor stands in the slot it lands in, in the canvas's margin too (held just past the canvas while the slot is
        // below it), never sliding.
        expect(Math.abs(s.anchor - Math.min(s.slot, s.edge)), `${at}: floor`).toBeLessThanOrEqual(1);
        // The cubes: never above that slot (they came down from the top once), and from under the screen at the start.
        expect(s.cloud, `${at}: cubes`).toBeGreaterThanOrEqual(Math.min(s.slot, vh + 8) - 1);
        if (s.h < 0.28) expect(s.cloud, `${at}: cubes`).toBeGreaterThanOrEqual(vh);
      }
    }
  });

  test("under reduced motion each era's still stands in its slot", async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.route(/umami\.undrd\.app/, (route) => route.abort());
    await page.addInitScript(() => sessionStorage.setItem("pk-intro", "1"));
    await boot(page, project() === "chrome-hic" ? "/?perf" : "/?perf&quality=2");
    for (const id of ["undrd", "nutri-ventures", "novabase"]) {
      await page.locator(`#era-${id}`).evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 96, behavior: "instant" }));
      const s = await steady(page, id);
      for (const k of ["top", "bottom"] as const) expect(Math.abs(s.anchor![k] - s.slot[k]), `${id} ${k}`).toBeLessThanOrEqual(1);
      expect(s.b!.top, id).toBeGreaterThanOrEqual(s.slot.top - 1);
      expect(s.b!.bottom, id).toBeLessThanOrEqual(s.slot.bottom + 1);
    }
    await context.close();
  });
});

test.describe("an era's header: a state below 900 px, scrubbed from 900 px up", () => {
  test.skip(() => !["chrome-hic", "firefox", "webkit"].includes(project()), "WebGL tiers: chrome-hic, firefox and webkit");
  /** The header's elements that take the build (the director's `W_MARKS`). */
  const MARKS = ".pk-era__title, .pk-era__chip, .pk-adstrip, .pk-toy";
  /** Gamesys's header as the page has it: its state, the marks' inline `--w`, the title's `--w` and weight, the build. */
  const read = (page: Page) =>
    page.evaluate(
      ([marks, i]) => {
        const head = document.querySelector<HTMLElement>("#era-gamesys .pk-era__head")!;
        const title = head.querySelector<HTMLElement>(".pk-era__title")!;
        return {
          head: head.dataset.built ?? null,
          inline: [...document.querySelectorAll<HTMLElement>(marks)].map((el) => el.style.getPropertyValue("--w")).filter(Boolean),
          titleW: title.style.getPropertyValue("--w"),
          weight: Number(getComputedStyle(title).fontWeight),
          w: (window as unknown as { __pkEra: EraHook }).__pkEra.builds[i],
        };
      },
      [MARKS, ERA.gamesys] as const,
    );
  const headTop = (page: Page) => page.locator("#era-gamesys .pk-era__head").evaluate((el) => el.getBoundingClientRect().top + scrollY);

  test("390: no mark is written a scrubbed --w; the header is unbuilt ahead of its era and steps to built once it lands", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await boot(page, project() === "chrome-hic" ? "/?perf" : "/?perf&quality=2");
    const top = await headTop(page);
    // Ahead of it: the header a screen and a half down, its era not yet half built.
    await scrollTo(page, top - 1.5 * 844);
    let r = await read(page);
    expect(r.w, "Gamesys is under half built here").toBeLessThan(0.5);
    expect(r.head).toBe("0");
    await expect.poll(async () => (await read(page)).weight).toBe(800);
    // Through the build, a quarter screen at a time, to the header near the top: never a scrubbed --w on any mark.
    for (let y = top - 1.25 * 844; y <= top - 0.2 * 844; y += 844 / 4) {
      await scrollTo(page, y);
      r = await read(page);
      expect(r.inline, `no inline --w at ${Math.round(y)}`).toEqual([]);
      expect(r.head, `the header's state follows the build at ${Math.round(y)}`).toBe(r.w >= 0.5 ? "1" : "0");
    }
    expect(r.w, "Gamesys is built here").toBeGreaterThanOrEqual(0.5);
    await expect.poll(async () => (await read(page)).weight).toBe(900);
  });

  test("390 under reduced motion: the header stands built", async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.route(/umami\.undrd\.app/, (route) => route.abort());
    await page.addInitScript(() => sessionStorage.setItem("pk-intro", "1"));
    await boot(page, project() === "chrome-hic" ? "/?perf" : "/?perf&quality=2");
    const top = await headTop(page);
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), Math.round(top - 1.5 * 844));
    await expect.poll(async () => (await read(page)).head).toBe("1");
    const r = await read(page);
    expect(r.inline).toEqual([]);
    expect(r.weight).toBe(900);
    await context.close();
  });

  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ])
    test(`${viewport.width}: Pkage's beat ${viewport.width < 900 ? "rests while the page scrolls, and picks up once it is still" : "runs on while the page scrolls"}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await boot(page, project() === "chrome-hic" ? "/?perf" : "/?perf&quality=2");
      const top = await page.locator("#era-pkage .pk-era__head").evaluate((el) => el.getBoundingClientRect().top + scrollY);
      await scrollTo(page, top - 0.3 * viewport.height);
      const beat = () =>
        page.locator("#era-pkage .pk-era__title .a").evaluate((el) => el.getAnimations().find((a) => (a as CSSAnimation).animationName === "pk-beat")?.playState ?? "none");
      await expect.poll(beat).toBe("running");
      // A slow scroll, a few px a frame: the beat's state on each frame after the first moves.
      const states = await page.evaluate(async () => {
        const el = document.querySelector("#era-pkage .pk-era__title .a")!;
        const out: string[] = [];
        for (let i = 0; i < 10; i++) {
          window.scrollBy(0, 3);
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          out.push(el.getAnimations().find((a) => (a as CSSAnimation).animationName === "pk-beat")?.playState ?? "none");
        }
        return out;
      });
      expect(new Set(states.slice(1))).toEqual(new Set([viewport.width < 900 ? "paused" : "running"]));
      await expect.poll(beat).toBe("running");
    });

  test("1440: the marks scrub with the build, and the header takes no state", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await boot(page, project() === "chrome-hic" ? "/?perf" : "/?perf&quality=2");
    const top = await headTop(page);
    let scrubbed = false;
    for (let y = top - 900; y <= top && !scrubbed; y += 900 / 8) {
      await scrollTo(page, y);
      const r = await read(page);
      expect(r.head, `no header state at ${Math.round(y)}`).toBeNull();
      if (r.w > 0.05 && r.w < 0.95 && r.titleW) {
        expect(Number(r.titleW), "the title's --w is the build").toBeCloseTo(r.w, 1);
        expect(r.weight).toBeGreaterThan(800);
        expect(r.weight).toBeLessThan(900);
        scrubbed = true;
      }
    }
    expect(scrubbed, "a place where Gamesys is part built and its title scrubbed with it").toBe(true);
  });
});
