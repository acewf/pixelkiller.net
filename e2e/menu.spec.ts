import { expect, test, type Page } from "@playwright/test";
import { path } from "./helpers";

/**
 * On phones the readout's chip sits in the header's band under the MENU row (components/chrome/Chrome.tsx). It used to sit
 * over the top half of the MENU summary, so a tap there toggled the sound and a click on MENU was intercepted. Neither the
 * chip nor its hit area may lie over the summary, nor, with the menu open, over the menu's first link, nor below the
 * header, where a tap belongs to the page under it. The hit area is the chip's whole band instead: 24px tall (WCAG 2.5.8, no spacing exception), as wide as
 * the readout and the toggle together.
 */

/** Where the toggle takes a tap: its rows down the chip's centre, its columns across the band, and the rows below the header (88-116px) that it takes near the right edge. */
async function soundTarget(page: Page) {
  return page.evaluate(() => {
    const on = (x: number, y: number) => !!document.elementFromPoint(x, y)?.closest(".pk-snd");
    const header = document.querySelector("header")!.getBoundingClientRect();
    const chip = document.querySelector(".pk-hud")!.getBoundingClientRect();
    const snd = document.querySelector(".pk-snd")!.getBoundingClientRect();
    const rows: number[] = [];
    for (let y = 0; y < 200; y += 1) if (on(snd.left + snd.width / 2, y + 0.5)) rows.push(y);
    const middle = snd.top + snd.height / 2;
    let columns = 0;
    for (let x = 0; x < innerWidth; x += 1) if (on(x + 0.5, middle)) columns++;
    let below = 0;
    for (let y = 88; y <= 116; y += 1) for (let x = chip.left - 8; x < innerWidth; x += 2) if (on(x, y + 0.5)) below++;
    return { rows: rows.length, last: rows.at(-1) ?? -1, columns, below, headerBottom: header.bottom };
  });
}
test.beforeEach(async ({ page }) => {
  await page.route(/umami\.undrd\.app/, (route) => route.abort());
  await page.addInitScript(() => sessionStorage.setItem("pk-intro", "1"));
});

for (const width of [390, 375, 320])
  test(`${width}px: every point of MENU is MENU, it opens on a click, and the sound toggle's target is the chip's band inside the header`, async ({ page }) => {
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

    // The toggle's hit area: the chip's band, at least 44px wide, wholly inside the header; the page under the header keeps its taps.
    await page.mouse.wheel(0, 600);
    await expect(page.locator("header")).toHaveAttribute("data-scrolled", "");
    const target = await soundTarget(page);
    expect(target.rows).toBeGreaterThanOrEqual(24);
    expect(target.last).toBeLessThan(target.headerBottom);
    expect(target.columns).toBeGreaterThanOrEqual(44);
    expect(target.below).toBe(0);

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

// Between 720 and 900px the nav links show, and the chip still sits in the header band below them, clear of every link.
for (const width of [768, 899])
  test(`${width}px: the sound chip sits under the nav links, never over one, its target inside the header`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1024 });
    await page.goto(path("/work/ledger-wallet"));
    const r = await page.evaluate(() => {
      const snd = document.querySelector(".pk-snd")!.getBoundingClientRect();
      const links = [...document.querySelectorAll("header nav ul a")].map((a) => a.getBoundingClientRect());
      const overlap = links.some((l) => snd.left < l.right && snd.right > l.left && snd.top < l.bottom && snd.bottom > l.top);
      // Every point of every link is the link.
      let covered = 0;
      for (const l of links)
        for (let x = l.left + 0.5; x < l.right; x += 2)
          for (let y = l.top + 0.5; y < l.bottom; y += 2) if (document.elementFromPoint(x, y)?.closest("a") === null) covered++;
      return { overlap, covered, top: snd.top };
    });
    expect(r.overlap).toBe(false);
    expect(r.covered).toBe(0);
    expect(r.top).toBeLessThan(88);
    const target = await soundTarget(page);
    expect(target.rows).toBeGreaterThanOrEqual(24);
    expect(target.last).toBeLessThan(target.headerBottom);
    expect(target.columns).toBeGreaterThanOrEqual(44);
    expect(target.below).toBe(0);
  });
