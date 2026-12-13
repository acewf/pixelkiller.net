import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { hSpan, type Extent } from "../src/webgl/eras/build";
import { allScripts, collectScripts, ERA_MODULE, ERA_STAGE, path, project } from "./helpers";

/**
 * The era stage (#30): the canvas under Work, its director and the voxel hand-over. Under `?perf` the director
 * exposes `window.__pkEra` (builds, `h`, cubes drawn last frame, frames drawn). The WebGL checks run in the
 * chrome-hic project; the css project checks that none of this is ever downloaded.
 */

interface EraHook {
  builds: number[];
  h: number[];
  cubes: number;
  frames: number;
  era: number;
  loaded: string[];
}
const hook = (page: Page) => page.evaluate(() => (window as unknown as { __pkEra?: EraHook }).__pkEra && { ...(window as unknown as { __pkEra: EraHook }).__pkEra, builds: [...(window as unknown as { __pkEra: EraHook }).__pkEra.builds], h: [...(window as unknown as { __pkEra: EraHook }).__pkEra.h] });
const POOL = { wide: 297, narrow: 90 };
const UNDRD_ROW = "undrd-control";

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

/** Scrolls without a glide and waits for the builds and hand-overs to settle on the position. */
async function scrollTo(page: Page, y: number) {
  await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), Math.round(y));
  let last = "";
  await expect
    .poll(
      async () => {
        const s = await hook(page);
        const now = JSON.stringify([s?.builds, s?.h, s?.loaded]);
        const same = now === last;
        last = now;
        return same;
      },
      { intervals: [150], timeout: 8000 },
    )
    .toBe(true);
}

/** The eras' extents in the document, as the director measures them. */
const extents = (page: Page): Promise<Extent[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll("#work section[data-era]")].map((s) => {
      const r = s.getBoundingClientRect();
      return { top: r.top + scrollY, bot: r.bottom + scrollY };
    }),
  );

/** The scroll position at the middle of hand-over j (0: floor to Undrd, 1: Undrd to Ledger, ... 9: Novabase to floor). */
async function handOver(page: Page, j: number, at = 0.5) {
  const eras = await extents(page);
  const vh = await page.evaluate(() => innerHeight);
  const [a, b] = hSpan(eras[j - 1] ?? null, eras[j] ?? null, vh);
  return a + (b - a) * at - vh / 2;
}

const SIZES = [
  { name: "1440", viewport: { width: 1440, height: 900 }, pool: POOL.wide },
  { name: "390", viewport: { width: 390, height: 844 }, pool: POOL.narrow },
] as const;

test.describe("css tier", () => {
  test.skip(() => project() !== "css", "the css project");

  test("downloads no era stage code, whatever is scrolled through", async ({ page }) => {
    const read = collectScripts(page);
    await page.goto(path("/"));
    await page.waitForLoadState("networkidle");
    for (const id of ["era-undrd", "era-ledger", "era-gamesys", "roles"]) {
      await page.locator(`#${id}`).evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
      await page.waitForTimeout(250);
    }
    await page.waitForLoadState("networkidle");
    const scripts = await allScripts(read);
    expect(scripts.length).toBeGreaterThan(0);
    for (const { url, body } of scripts) {
      expect(body, `era stage in ${url}`).not.toContain(ERA_STAGE);
      expect(body, `era module in ${url}`).not.toContain(ERA_MODULE("undrd"));
    }
    await expect(page.locator("canvas.pk-era-stage")).toBeHidden();
    // The css tier's own floor: the grid plane and Undrd's plate.
    await expect(page.locator(".pk-grid-plane")).toHaveCount(1);
    await expect(page.locator("#era-undrd .pk-plate svg")).toHaveCount(1);
    // Short corridors.
    const corridor = await page.locator(".pk-corridor").first().evaluate((el) => el.getBoundingClientRect().height / innerHeight);
    expect(corridor).toBeCloseTo(0.24, 2);
  });
});

test.describe("era stage", () => {
  test.skip(() => project() !== "chrome-hic", "WebGL tiers: the chrome-hic project");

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

  test("fetches an era's module only once its section is within 1.5 viewports", async ({ page }) => {
    const read = collectScripts(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await boot(page, "/?perf#roles");
    await page.waitForTimeout(1200);
    await page.waitForLoadState("networkidle");
    const before = await allScripts(read);
    expect(before.some((s) => s.body.includes(ERA_STAGE)), "the stage itself is loaded").toBe(true);
    expect(before.some((s) => s.body.includes(ERA_MODULE("undrd"))), "Undrd before its section is near").toBe(false);
    expect((await hook(page))?.loaded).toEqual([]);
    await page.locator("#era-undrd").evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
    await expect.poll(async () => (await hook(page))?.loaded, { timeout: 8000 }).toEqual(["undrd"]);
    await page.waitForLoadState("networkidle");
    const after = await allScripts(read);
    expect(after.some((s) => s.body.includes(ERA_MODULE("undrd")))).toBe(true);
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

  for (const size of SIZES) {
    test.describe(size.name, () => {
      test.use({ viewport: size.viewport });

      test("cubes only in a hand-over: none at the Undrd peak and on the bare floor, the whole pool mid hand-over", async ({ page }) => {
        await boot(page);
        const eras = await extents(page);
        const vh = size.viewport.height;
        await scrollTo(page, (eras[0].top + eras[0].bot) / 2 - vh / 2);
        let s = (await hook(page))!;
        expect(s.builds[0]).toBe(1);
        expect(s.cubes).toBe(0);
        await scrollTo(page, eras[0].top - 1.5 * vh);
        expect((await hook(page))!.cubes).toBe(0);
        // Floor to Undrd, Undrd to Ledger (the fallback), Ledger to Square Enix (both fallbacks), Novabase to the floor.
        for (const j of [0, 1, 2, 9]) {
          await scrollTo(page, await handOver(page, j));
          s = (await hook(page))!;
          expect(s.h[j], `hand-over ${j}`).toBeGreaterThan(0.3);
          expect(s.h[j], `hand-over ${j}`).toBeLessThan(0.7);
          expect(s.cubes, `hand-over ${j}`).toBe(size.pool);
          // Two eras never both above 0.5.
          expect(s.builds.filter((b) => b > 0.5).length).toBeLessThanOrEqual(1);
        }
      });

      test("h is the same at the same position, scrolled to from above and from below", async ({ page }) => {
        await boot(page);
        const eras = await extents(page);
        const vh = size.viewport.height;
        for (const j of [0, 1]) {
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

      test("reduced motion: still frames, identical a second apart, at the Undrd peak and mid hand-over; no cubes", async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await boot(page);
        const eras = await extents(page);
        const vh = size.viewport.height;
        for (const y of [(eras[0].top + eras[0].bot) / 2 - vh / 2, await handOver(page, 1)]) {
          await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), Math.round(y));
          await page.waitForTimeout(900);
          const canvas = page.locator("canvas.pk-era-stage");
          const a = await canvas.screenshot();
          const frames = (await hook(page))!.frames;
          await page.waitForTimeout(1000);
          const b = await canvas.screenshot();
          expect(a.equals(b), `still at ${Math.round(y)}`).toBe(true);
          const s = (await hook(page))!;
          expect(s.frames).toBe(frames);
          expect(s.cubes).toBe(0);
        }
      });
    });
  }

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

  for (const tier of ["hic", "overlay"] as const) {
    test(`a kill from an Undrd row and Back (${tier}): scroll restored, the era drawn before the page shows`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.addInitScript(() => {
        const w = window as unknown as { __shown: { drawn: boolean; stage?: string }[] };
        w.__shown = [];
        document.addEventListener("DOMContentLoaded", () => {
          new MutationObserver(() => {
            if (document.documentElement.dataset.transition || location.pathname !== "/") return;
            const c = document.querySelector<HTMLElement>("canvas.pk-era-stage");
            w.__shown.push({ drawn: c?.dataset.drawn !== undefined, stage: c?.dataset.stage });
          }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-transition"] });
        });
      });
      await boot(page, tier === "hic" ? `/?perf#project-${UNDRD_ROW}` : `/?perf&tier=overlay#project-${UNDRD_ROW}`);
      await expect(page.locator("html")).toHaveAttribute("data-enhancer", tier);
      await page.waitForTimeout(800);
      // The hic stage copies the era canvas into its snapshot: its buffer is kept there, and only there.
      const kept = await page.locator("canvas.pk-era-stage").evaluate((c: HTMLCanvasElement) => c.getContext("webgl2")?.getContextAttributes()?.preserveDrawingBuffer);
      expect(kept).toBe(tier === "hic");
      const before = await page.evaluate(() => scrollY);
      await page.locator(`#project-${UNDRD_ROW} h4 a`).click();
      await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
      await expect(page.locator("html")).not.toHaveAttribute("data-transition", /.+/);
      await page.waitForTimeout(400);
      // The panel's back link (a pinned tier keeps its `?tier=` on it).
      await page.locator("main a[data-transition-link]:is([href='/'], [href^='/?'])").first().click();
      await expect(page.locator("#work")).toBeAttached();
      await expect(page.locator("html")).not.toHaveAttribute("data-transition", /.+/, { timeout: 8000 });
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
      expect(Math.abs((await page.evaluate(() => scrollY)) - before)).toBeLessThanOrEqual(2);
      const shown = await page.evaluate(() => (window as unknown as { __shown: { drawn: boolean }[] }).__shown);
      expect(shown.length, "the page was shown").toBeGreaterThan(0);
      expect(shown[shown.length - 1].drawn, "the era canvas had drawn when the page showed").toBe(true);
      // Undrd is settled at its peak (its build drives --w on the section).
      await expect.poll(() => page.locator("#era-undrd").evaluate((el) => (el as HTMLElement).style.getPropertyValue("--w"))).toBe("1.000");
    });
  }

  for (const size of SIZES) {
    test(`rendered-pixel contrast through the hero join, Undrd and its two hand-overs at ${size.name}`, async ({ page }) => {
      test.setTimeout(240_000);
      await page.setViewportSize(size.viewport);
      await boot(page);
      const vh = size.viewport.height;
      const work = await page.locator("#work").evaluate((el) => el.getBoundingClientRect().top + scrollY);
      const eras = await extents(page);
      const from = work - 0.6 * vh;
      const to = eras[1].top;
      // Colours are read off the page and then hidden for the capture: nothing may be mid-transition between the two.
      await page.addStyleTag({ content: "*, *::before, *::after { transition: none !important; }" });
      const worst: { ratio: number; at: number; text: string }[] = [];
      let boxes = 0;
      for (let y = from; y <= to; y += 0.07 * vh) {
        await scrollTo(page, y);
        const texts = await page.evaluate(() => {
          const out: { x: number; y: number; w: number; h: number; c: number[]; large: boolean; text: string }[] = [];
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
            if (r.width < 2 || r.height < 2 || r.bottom < 84 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
            const cs = getComputedStyle(el);
            const m = /rgba?\(([^)]+)\)/.exec(cs.color);
            if (!m) continue;
            const c = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
            const size = parseFloat(cs.fontSize);
            const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
            out.push({ x: Math.max(0, r.left), y: Math.max(84, r.top), w: Math.min(innerWidth, r.right) - Math.max(0, r.left), h: Math.min(innerHeight, r.bottom) - Math.max(84, r.top), c, large, text: `${t.slice(0, 24)} [${el.className}] ${cs.color} @${Math.round(r.left)},${Math.round(r.top)}` });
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
