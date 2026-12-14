import { expect, test } from "@playwright/test";
import { path } from "./helpers";

/**
 * On phones the readout's chip sits in the header's band under the MENU row (components/chrome/Chrome.tsx). It used to sit
 * over the top half of the MENU summary, so a tap there toggled the sound and a click on MENU was intercepted. Neither the
 * chip nor its 44px hit area may lie over the summary, nor, with the menu open, over the menu's first link.
 */
test.beforeEach(async ({ page }) => {
  await page.route(/umami\.undrd\.app/, (route) => route.abort());
  await page.addInitScript(() => sessionStorage.setItem("pk-intro", "1"));
});

for (const width of [390, 375, 320])
  test(`${width}px: every point of MENU is MENU, it opens on a click, and the sound toggle keeps a 44px target`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(path("/work/ledger-wallet"));
    const covered = await page.evaluate(() => {
      const s = document.querySelector("header summary")!.getBoundingClientRect();
      let n = 0;
      for (let x = s.left + 0.5; x < s.right; x += 1)
        for (let y = s.top + 0.5; y < s.bottom; y += 1) if (!document.elementFromPoint(x, y)?.closest("summary")) n++;
      return n;
    });
    expect(covered).toBe(0);

    // The toggle's hit area: the rows of its centre column that land on it.
    const target = await page.evaluate(() => {
      const b = document.querySelector(".pk-snd")!.getBoundingClientRect();
      let n = 0;
      for (let y = 0; y < 200; y += 1) if (document.elementFromPoint(b.left + b.width / 2, y + 0.5)?.closest(".pk-snd")) n++;
      return n;
    });
    expect(target).toBeGreaterThanOrEqual(44);

    await page.locator("header summary").click();
    await expect(page.locator("header details")).toHaveAttribute("open", "");
    const link = await page.evaluate(() => {
      const a = document.querySelector("header details ul a")!.getBoundingClientRect();
      let n = 0;
      for (let x = a.left + 0.5; x < a.right; x += 2)
        for (let y = a.top + 0.5; y < a.bottom; y += 2) if (!document.elementFromPoint(x, y)?.closest("header details ul a")) n++;
      return n;
    });
    expect(link).toBe(0);
  });
