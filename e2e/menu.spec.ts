import { expect, test, type Page } from "@playwright/test";
import { path } from "./helpers";

/**
 * On phones and tablets the readout's chip sits in the header's band under the MENU / nav row (components/chrome/Chrome.tsx).
 * It used to sit over the top half of the MENU summary, so a click on MENU was intercepted. It may not lie over the
 * summary, nor, with the menu open, over the menu's first link, nor over a nav link, nor below the 80px header; and its
 * readout stays on show there, on one line.
 */

/** Where the chip sits against the header, and what its readout shows. */
async function chip(page: Page) {
  return page.evaluate(() => {
    const header = document.querySelector("header")!.getBoundingClientRect();
    const readout = document.querySelector<HTMLElement>(".pk-readout")!;
    const r = readout.getBoundingClientRect();
    const style = getComputedStyle(document.querySelector(".pk-hud")!);
    return {
      top: r.top,
      bottom: r.bottom,
      height: r.height,
      shown: style.display !== "none" && style.visibility === "visible",
      text: readout.innerText.trim(),
      headerHeight: header.height,
      headerBottom: header.bottom,
    };
  });
}

/** The chip lies in the header's band, wholly inside the header, with its readout on show on one 11px line. */
async function expectInBand(page: Page) {
  const c = await chip(page);
  expect(c.headerHeight).toBe(80);
  expect(c.shown).toBe(true);
  expect(c.text).not.toBe("");
  expect(c.height).toBeGreaterThan(0);
  expect(c.height).toBeLessThan(16);
  expect(c.top).toBeGreaterThanOrEqual(62);
  expect(c.bottom).toBeLessThanOrEqual(c.headerBottom);
}

test.beforeEach(async ({ page }) => {
  await page.route(/umami\.undrd\.app/, (route) => route.abort());
  await page.addInitScript(() => sessionStorage.setItem("pk-intro", "1"));
});

for (const width of [390, 375, 320])
  test(`${width}px: every point of MENU is MENU, it opens on a click, and the readout's chip sits in the header's band under it`, async ({ page }) => {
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

    // On the header's veil too, once the page has scrolled.
    await page.mouse.wheel(0, 600);
    await expect(page.locator("header")).toHaveAttribute("data-scrolled", "");
    await expectInBand(page);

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
  test(`${width}px: the readout's chip sits under the nav links, never over one, inside the header`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1024 });
    await page.goto(path("/work/ledger-wallet"));
    const r = await page.evaluate(() => {
      const hud = document.querySelector(".pk-hud")!.getBoundingClientRect();
      const links = [...document.querySelectorAll("header nav ul a")].map((a) => a.getBoundingClientRect());
      const overlap = links.some((l) => hud.left < l.right && hud.right > l.left && hud.top < l.bottom && hud.bottom > l.top);
      // Every point of every link is the link.
      let covered = 0;
      for (const l of links)
        for (let x = l.left + 0.5; x < l.right; x += 2)
          for (let y = l.top + 0.5; y < l.bottom; y += 2) if (document.elementFromPoint(x, y)?.closest("a") === null) covered++;
      return { overlap, covered };
    });
    expect(r.overlap).toBe(false);
    expect(r.covered).toBe(0);
    await expectInBand(page);
  });
