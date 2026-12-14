import { expect, test, type Page } from "@playwright/test";
import { site } from "../src/content/site";
import { path } from "./helpers";

const SLUG = "ledger-wallet";
const copy = site.chrome.sound;
const OFF = `${copy.label} ${copy.off}`;
const ON = `${copy.label} ${copy.on}`;

test.beforeEach(async ({ page }) => {
  await page.route(/umami\.undrd\.app/, (route) => route.abort());
});

interface Spy {
  contexts: number;
  oscillators: { type: string; hz: number[] }[];
  filters: { type: string; hz: number[] }[];
  sources: number;
}

/** Replaces AudioContext with a recorder (and skips the intro), so a test can see what the page asked it to play. */
async function stubAudio(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem("pk-intro", "1");
    const spy: Spy = { contexts: 0, oscillators: [], filters: [], sources: 0 };
    (window as unknown as { __audio: Spy }).__audio = spy;
    const param = (log: number[]) => ({
      set value(v: number) {
        log.push(v);
      },
      get value() {
        return log[log.length - 1] ?? 0;
      },
      setValueAtTime: (v: number) => void log.push(v),
      linearRampToValueAtTime: () => {},
      exponentialRampToValueAtTime: () => {},
    });
    const node = () => ({ connect: () => {}, start: () => {}, stop: () => {} });
    class FakeAudioContext {
      state = "running";
      currentTime = 0;
      sampleRate = 8000;
      destination = {};
      constructor() {
        spy.contexts++;
      }
      createGain = () => ({ ...node(), gain: param([]) });
      createOscillator = () => {
        const hz: number[] = [];
        const o = { ...node(), type: "sine", frequency: param(hz) };
        spy.oscillators.push(Object.defineProperty({ type: "", hz }, "type", { get: () => o.type, enumerable: true }));
        return o;
      };
      createBiquadFilter = () => {
        const hz: number[] = [];
        const f = { ...node(), type: "lowpass", frequency: param(hz), Q: param([]) };
        spy.filters.push(Object.defineProperty({ type: "", hz }, "type", { get: () => f.type, enumerable: true }));
        return f;
      };
      createBufferSource = () => {
        spy.sources++;
        return { ...node(), buffer: null };
      };
      createBuffer = (_c: number, length: number) => ({ getChannelData: () => new Float32Array(length) });
      resume = async () => {};
      suspend = async () => {};
      close = async () => {};
    }
    (window as unknown as { AudioContext: unknown }).AudioContext = FakeAudioContext;
  });
}

const spy = (page: Page) => page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as { __audio: Spy }).__audio)) as Spy);
// Named "Sound" for assistive tech (its state is aria-pressed); the face reads `SND OFF` / `SND ON`, hidden from the name.
const toggle = (page: Page) => page.getByRole("button", { name: copy.name, exact: true });
const face = (page: Page) => toggle(page).locator('[aria-hidden="true"]');

const mounted = (page: Page) =>
  page.waitForFunction(() => {
    const kind = document.documentElement.dataset.enhancer;
    return kind === "css" || (!!kind && !!document.querySelector("canvas.pk-curtain"));
  });

/** The tier's stage has mounted (or the tier has none), so a click plays the transition. A page whose tier was corrected reloads once. */
async function ready(page: Page) {
  await mounted(page);
  const mismatch = await page.evaluate(() => {
    const d = document.documentElement.dataset;
    return !!d.nextTier && d.nextTier !== d.tier;
  });
  if (mismatch) {
    await page.reload();
    await mounted(page);
  }
}

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" && !m.location().url.includes("umami.undrd.app")) errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

test("the toggle is in every tier, off by default, and creates no AudioContext", async ({ page }) => {
  const errors = watchErrors(page);
  await stubAudio(page);
  await page.goto(path("/"));
  const button = toggle(page);
  await expect(button).toBeVisible();
  await expect(face(page)).toHaveText(OFF, { ignoreCase: true });
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await page.mouse.move(400, 300);
  await page.mouse.click(10, 10);
  await page.waitForTimeout(300);
  expect((await spy(page)).contexts).toBe(0);
  expect(await page.evaluate(() => localStorage.getItem("pk-sound"))).toBeNull();
  expect(errors).toEqual([]);
});

test("the sound code is not fetched until sound is turned on", async ({ page }) => {
  await stubAudio(page);
  const scripts: string[] = [];
  page.on("response", (res) => {
    if (/\.js(\?|$)/.test(res.url())) scripts.push(res.url());
  });
  const withMarker = async () => {
    const bodies = await Promise.all(scripts.map((u) => page.request.get(u).then((r) => r.text()).catch(() => "")));
    return bodies.filter((b) => b.includes("bandpass")).length;
  };
  await page.goto(path("/"));
  await page.waitForLoadState("networkidle");
  expect(await withMarker()).toBe(0);
  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(withMarker).toBeGreaterThan(0);
});

test("pressing it turns sound on, makes the context on that gesture, and survives a reload", async ({ page }) => {
  const errors = watchErrors(page);
  await stubAudio(page);
  await page.goto(path("/"));
  await toggle(page).click();
  await expect(face(page)).toHaveText(ON, { ignoreCase: true });
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await spy(page)).contexts).toBe(1);
  expect(await page.evaluate(() => localStorage.getItem("pk-sound"))).toBe("on");

  await page.reload();
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
  await expect(face(page)).toHaveText(ON, { ignoreCase: true });
  // Still silent until a gesture on this page: no context yet.
  expect((await spy(page)).contexts).toBe(0);
  expect(errors).toEqual([]);

  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
  await page.reload();
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
});

test("a kill with sound on schedules the kill sound", async ({ page }) => {
  const errors = watchErrors(page);
  await stubAudio(page);
  await page.goto(path("/"));
  await ready(page);
  await toggle(page).click();
  await expect.poll(async () => (await spy(page)).contexts).toBe(1);
  await page.locator(`a[data-plan-cell][href^="/work/${SLUG}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/work/${SLUG}`));
  await expect
    .poll(async () => {
      const s = await spy(page);
      return s.filters.some((f) => f.type === "bandpass" && f.hz.includes(1800)) && s.oscillators.some((o) => o.hz.includes(60)) && s.sources > 0;
    })
    .toBe(true);
  expect(errors).toEqual([]);
});

test("a kill with sound off plays nothing", async ({ page }) => {
  await stubAudio(page);
  await page.goto(path("/"));
  await ready(page);
  await page.locator(`a[data-plan-cell][href^="/work/${SLUG}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/work/${SLUG}`));
  await page.waitForTimeout(500);
  const s = await spy(page);
  expect(s.contexts).toBe(0);
  expect(s.oscillators).toEqual([]);
});

test("the toggle works from the keyboard", async ({ page }) => {
  await stubAudio(page);
  await page.goto(path("/"));
  const button = toggle(page);
  await button.focus();
  await expect(button).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Space");
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Space");
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await spy(page)).contexts).toBeGreaterThanOrEqual(1);
});
