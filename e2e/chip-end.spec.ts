import { expect, test, type Page } from "@playwright/test";
import { site } from "../src/content/site";
import { path } from "./helpers";

/**
 * On desktop the readout's chip fades out over Contact and the footer (ground.ts writes `data-end`), so it never reads as a
 * line of the footer. Faded, it must still answer what the visitor does there: the readout's notice (COPIED, from Contact's
 * email) shows, and the sound toggle, the page's last tab stop, shows while it has keyboard focus and takes the press.
 */
test.beforeEach(async ({ page }) => {
  await page.route(/umami\.undrd\.app/, (route) => route.abort());
  await page.addInitScript(() => {
    sessionStorage.setItem("pk-intro", "1");
    // A clipboard that always takes the text, in every browser, with no permission prompt.
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.resolve() }, configurable: true });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
});

const chip = (page: Page) =>
  page.evaluate(() => {
    const hud = document.querySelector(".pk-hud")!;
    const snd = document.querySelector(".pk-snd")!.getBoundingClientRect();
    return {
      end: hud.hasAttribute("data-end"),
      opacity: Number(getComputedStyle(hud).opacity),
      hit: document.elementFromPoint(snd.left + snd.width / 2, snd.top + snd.height / 2)?.closest(".pk-snd") !== null,
      notice: document.querySelector(".pk-readout__live")!.textContent,
    };
  });

test("at the end of the page the chip fades and takes no click, but the COPIED notice shows on it", async ({ page }) => {
  await page.goto(path("/"));
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
  await expect.poll(async () => (await chip(page)).end).toBe(true);
  await expect.poll(async () => (await chip(page)).opacity).toBe(0);
  expect((await chip(page)).hit).toBe(false);

  await page.locator('#contact a[href^="mailto:"]').first().click();
  await expect.poll(async () => (await chip(page)).notice?.toLowerCase()).toBe(site.chrome.readout.copied.toLowerCase());
  await expect.poll(async () => (await chip(page)).opacity).toBe(1);
});

test("the sound toggle is the last tab stop, and shows and takes the press at the end of the page while it has focus", async ({ page, browserName }) => {
  // Safari moves focus to links and buttons with Option+Tab.
  const TAB = browserName === "webkit" ? "Alt+Tab" : "Tab";
  await page.goto(path("/"));
  let presses = 0;
  while (!(await page.evaluate(() => document.activeElement?.classList.contains("pk-snd") ?? false))) {
    expect(++presses, "the toggle is reached by Tab").toBeLessThan(400);
    await page.keyboard.press(TAB);
  }
  // Focus on the footer's last link brought the end of the page into view: the chip is faded there, except while focused.
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
  await expect.poll(async () => (await chip(page)).end).toBe(true);
  // Past the fade's length (dur-3), the focused chip is still fully there, and its toggle still takes the pointer.
  await page.waitForTimeout(800);
  expect(await chip(page)).toMatchObject({ opacity: 1, hit: true });
  await page.keyboard.press("Enter");
  await expect(page.locator(".pk-snd")).toHaveAttribute("aria-pressed", "true");

  // Focus moves back into the page: the chip steps aside again.
  await page.keyboard.press(browserName === "webkit" ? "Alt+Shift+Tab" : "Shift+Tab");
  await expect.poll(async () => (await chip(page)).opacity).toBe(0);
});
