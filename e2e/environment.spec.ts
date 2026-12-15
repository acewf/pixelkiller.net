import { expect, test, type Page } from "@playwright/test";
import { career } from "../src/content/career";
import { path } from "./helpers";

const ledger = career.projects.find((p) => p.slug === "ledger-wallet")!;
const CELL = ledger.cell[1] * 9 + ledger.cell[2] * 3 + ledger.cell[0];

/**
 * The cube environment's response to a kill and to Back (#23): flash, shock ring, light dip and camera
 * push while the page is still the home page, and the light and camera coming back after Back. Read
 * through the scene's `?perf` hook, `__pkScene.fx()`, sampled every frame by a loop in the page.
 */

type Fx = { t: number | null; flash: number; ring: number; radius: number; light: number; push: number; kick: number; shards: number; dipped: boolean };
type Sample = Fx & { at: number; mounted: boolean };

test.beforeEach(async ({ page }) => {
  await page.route(/umami\.undrd\.app/, (route) => route.abort());
  await page.addInitScript(() => {
    sessionStorage.setItem("pk-intro", "1");
    const w = window as unknown as { __fx: unknown[]; __pkScene?: { fx(): unknown } };
    w.__fx = [];
    const loop = () => {
      const fx = w.__pkScene?.fx();
      w.__fx.push({ at: performance.now(), mounted: !!fx, ...((fx as object) ?? {}) });
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
});

const samples = (page: Page) => page.evaluate(() => (window as unknown as { __fx: Sample[] }).__fx);
const sceneReady = (page: Page) =>
  page.waitForFunction(() => {
    const scene = (window as unknown as { __pkScene?: { intro: string; cell(i: number): unknown } }).__pkScene;
    return scene?.intro === "done" && !!scene.cell(13);
  });

/** Presses the first solid cell the scene can see; returns its index. */
async function pressACell(page: Page): Promise<number> {
  const at = await page.evaluate((i) => (window as unknown as { __pkScene: { cell(i: number): { x: number; y: number } } }).__pkScene.cell(i), CELL);
  const size = page.viewportSize()!;
  await page.mouse.move(at.x * size.width, at.y * size.height);
  await expect(page.locator("html")).toHaveAttribute("data-cell-hover", "");
  const hot = Number(await page.locator("[data-plan-cell][data-hot]").getAttribute("data-plan-cell"));
  await page.mouse.down();
  await page.mouse.up();
  return hot;
}

async function open(page: Page) {
  // The cube's quality pinned at Q2: the kill's debris is a Q2 effect, and a test browser that starts cold beside other
  // workers can have its ladder step down in the seconds the curtain takes to be ready (curtain.ts holdCurtainAfterScene).
  await page.goto(path("/?perf&quality=2"));
  const kind = await page.waitForFunction(() => document.documentElement.dataset.enhancer).then((h) => h.jsonValue());
  test.skip(kind === "css", "the css tier has no environment");
  // The stage that plays the transition, registered (`data-curtain`): its canvas is in the page a few frames earlier.
  const stage = () => page.waitForFunction(() => document.documentElement.dataset.curtain === "ready");
  await stage();
  // A page whose tier was corrected navigates as a document until its next load: start from a settled one.
  const mismatch = () =>
    page.evaluate(() => {
      const d = document.documentElement.dataset;
      return !!d.nextTier && d.nextTier !== d.tier;
    });
  if (await mismatch()) {
    await page.reload();
    await stage();
  }
  await sceneReady(page);
  return kind;
}

test.describe("kill and Back drive the cube environment", () => {
  test("a kill flashes the cell, runs the ring, dips the light and pushes the camera, and Back returns them", async ({ page }) => {
    const kind = await open(page);
    const hot = await pressACell(page);
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });

    const kill = (await samples(page)).filter((s) => s.mounted && s.t !== null);
    // The software-GL test browser draws a frame every 50 to 130 ms, so look at the frames that exist: the first
    // one after the click is at about t = 40 to 100 ms. The ring is already running in it, and the flash is on
    // unless that frame came after the flash's 90 ms.
    const first = kill[0];
    expect(first.t!).toBeLessThan(250);
    expect(first.ring).toBeGreaterThan(0.8);
    expect(first.radius).toBeGreaterThan(0);
    if (first.t! < 85) expect(kill.some((s) => s.flash > 0.2)).toBe(true);
    expect(kill.filter((s) => s.t! >= 90).every((s) => s.flash === 0)).toBe(true);
    // The light falls to a quarter and the camera pushes in before the cover closes (the scene is unmounted at the swap).
    // The hic stage swaps as soon as its opaque first frame is up (the dip, from 120 to 680 ms, would be under it), so there the
    // scene is gone a few frames in: the light has begun to fall and the camera to push, and the page is already hidden.
    if (kind === "hic") {
      // How far in the scene got before it unmounted varies with the machine (a few software-GL frames). The light starts
      // to fall at 120 ms, so the dip can only be seen if a frame was drawn after that; if the last frame came earlier,
      // there was nothing to see yet (the Back half of this test proves the dip finishes). The push starts at 0.
      const last = kill[kill.length - 1].t!;
      if (last >= 140) expect(Math.min(...kill.map((s) => s.light))).toBeLessThan(1);
      if (last >= 40) expect(Math.max(...kill.map((s) => s.push))).toBeGreaterThan(0);
    } else {
      expect(Math.min(...kill.map((s) => s.light))).toBeLessThan(0.35);
      expect(Math.max(...kill.map((s) => s.push))).toBeGreaterThan(0.95);
    }
    // The ring only ever grows while it is running.
    const radii = kill.filter((s) => s.ring > 0).map((s) => s.radius);
    expect(radii).toEqual([...radii].sort((a, b) => a - b));
    // Debris flew (Q2) and dust took an impulse.
    expect(Math.max(...kill.map((s) => s.shards))).toBeGreaterThanOrEqual(8);
    expect(Math.max(...kill.map((s) => s.kick))).toBeGreaterThan(0.5);

    // Back: home mounts dipped, then the light returns and the camera eases out.
    const before = (await samples(page)).length;
    await page.evaluate(() => history.back());
    await expect(page.locator(`[data-plan-cell="${hot}"]`)).toBeFocused({ timeout: 8000 });
    // The relight is over when the session's environment is no longer dipped (a fresh scene reports light 1 before its first frame).
    await expect.poll(() => page.evaluate(() => (window as unknown as { __pkScene?: { fx(): Fx } }).__pkScene?.fx().dipped), { timeout: 8000 }).toBe(false);
    await page.waitForTimeout(100);
    const back = (await samples(page)).slice(before).filter((s) => s.mounted);
    expect(back.some((s) => s.light < 0.6 && s.dipped)).toBe(true); // it came back dipped, not at once
    // and relit over time (in the hic tier the relight is 60 ms, under the canvas: only the snapshot of the settled cube is seen)
    if (kind !== "hic") expect(back.some((s) => s.light > 0.3 && s.light < 0.95)).toBe(true);
    const now = await page.evaluate(() => (window as unknown as { __pkScene: { fx(): Fx } }).__pkScene.fx());
    expect(now.dipped).toBe(false);
    expect(now.push).toBe(0);
    expect(now.light).toBe(1);
    expect(await page.evaluate(() => (window as unknown as { __pkScene: { killed(): number[] } }).__pkScene.killed())).toEqual([hot]);
  });

  test("the loop parks after the response: no frames once the hero is scrolled away", async ({ page }) => {
    await open(page);
    const hot = await pressACell(page);
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await page.evaluate(() => history.back());
    await expect(page.locator(`[data-plan-cell="${hot}"]`)).toBeFocused({ timeout: 8000 });
    await expect.poll(() => page.evaluate(() => (window as unknown as { __pkScene?: { fx(): Fx } }).__pkScene?.fx().dipped), { timeout: 8000 }).toBe(false);
    // Roles: off the hero, and short of Contact, where the hero's canvas comes back as the finale (r3-cube).
    await page.locator("#roles").evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY));
    await page.waitForTimeout(400);
    const frames = () => page.evaluate(() => (window as unknown as { __pkScene: { frames: number } }).__pkScene.frames);
    const parked = await frames();
    await page.waitForTimeout(500);
    expect(await frames()).toBe(parked);
  });

  test("a scene that parks mid-dip is not left dark when it wakes", async ({ page }) => {
    await open(page);
    const hot = await pressACell(page);
    await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
    await page.evaluate(() => history.back());
    await expect(page.locator(`[data-plan-cell="${hot}"]`)).toBeFocused({ timeout: 8000 });
    // Roles: off the hero, and short of Contact, where the hero's canvas comes back as the finale (r3-cube).
    await page.locator("#roles").evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + scrollY));
    await page.waitForTimeout(300);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(() => page.evaluate(() => (window as unknown as { __pkScene?: { fx(): Fx } }).__pkScene?.fx().dipped)).toBe(false);
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => (window as unknown as { __pkScene: { fx(): Fx } }).__pkScene.fx().light)).toBe(1);
  });

  test.describe("reduced motion", () => {
    test.use({ reducedMotion: "reduce" });

    test("no ring, no flash, no debris, no push, no dip: the cell just turns wire", async ({ page }) => {
      await open(page);
      const hot = await pressACell(page);
      await expect(page.locator("h1[data-panel-heading]")).toBeFocused({ timeout: 8000 });
      const all = (await samples(page)).filter((s) => s.mounted);
      expect(all.length).toBeGreaterThan(0);
      for (const s of all) {
        expect(s.ring).toBe(0);
        expect(s.flash).toBe(0);
        expect(s.shards).toBe(0);
        expect(s.push).toBe(0);
        expect(s.light).toBe(1);
        expect(s.dipped).toBe(false);
      }
      await page.evaluate(() => history.back());
      await expect(page.locator(`[data-plan-cell="${hot}"]`)).toBeFocused({ timeout: 8000 });
      await expect
        .poll(() => page.evaluate(() => (window as unknown as { __pkScene?: { killed(): number[] } }).__pkScene?.killed()))
        .toEqual([hot]);
      expect(await page.evaluate(() => (window as unknown as { __pkScene: { fx(): Fx } }).__pkScene.fx().light)).toBe(1);
    });
  });
});
