import { expect, test, type Page } from "@playwright/test";
import { site } from "../src/content/site";
import { path } from "./helpers";

/**
 * On desktop the readout's chip fades out over Contact and the footer (ground.ts writes `data-end`), so it never reads as a
 * line of the footer. Faded, it must still answer what the visitor does there: the readout's notice (COPIED, from Contact's
 * email) shows. Outside the hero and Work's eras (compact) its idle line goes, and the chip hides with it rather than leave
 * an empty plate over the copy.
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
    const r = hud.getBoundingClientRect();
    const style = getComputedStyle(hud);
    return {
      end: hud.hasAttribute("data-end"),
      hud: document.documentElement.dataset.hud,
      opacity: Number(style.opacity),
      visible: style.visibility === "visible",
      hit: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest(".pk-hud") !== null,
      text: (document.querySelector(".pk-readout") as HTMLElement).innerText.trim(),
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
  expect((await chip(page)).visible).toBe(true);
});

test("the chip shows its line over the hero, and hides rather than show an empty plate where the line goes", async ({ page }) => {
  await page.goto(path("/"));
  await expect.poll(async () => (await chip(page)).hud).toBe("full");
  expect(await chip(page)).toMatchObject({ visible: true, hit: false });
  expect((await chip(page)).text).not.toBe("");

  await page.evaluate(() => document.getElementById("craft")!.scrollIntoView({ behavior: "instant" }));
  await expect.poll(async () => (await chip(page)).hud).toBe("compact");
  expect(await chip(page)).toMatchObject({ visible: false, text: "" });

  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await expect.poll(async () => (await chip(page)).visible).toBe(true);
});
