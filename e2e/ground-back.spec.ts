import { expect, test, type Page } from "@playwright/test";
import { BASE, contrast, hexToRgb } from "../src/theme/eras";
import { path, project } from "./helpers";

/**
 * The chrome's ground after Back (council r2, change 1): Back from a light era's project to a dark page used to leave the
 * header and the readout in the light era's theme, measured from the page that had left (its copy was still in the hic
 * stage's canvas when the arriving page's ground watch measured). Each light era, from a dark project (Next, then Back)
 * and from a dark place on the home page.
 */
const LIGHT: readonly { dark: string; darkEra: string; light: string }[] = [
  { dark: "gamesys-casino-games", darkEra: "gamesys", light: "nutri-ventures" },
  { dark: "mobbit-queue-screens", darkEra: "mobbit", light: "digital-campaigns" },
  { dark: "pkage-flash-sites", darkEra: "pkage", light: "novabase-elearning" },
];

test.beforeEach(async ({ page }) => {
  await page.route(/umami\.undrd\.app/, (route) => route.abort());
  await page.addInitScript(() => sessionStorage.setItem("pk-intro", "1"));
});

/** The header's ink on its veil, and the readout's ground as ground.ts wrote it on the chip ("" on the plain ground). */
const chrome = (page: Page) =>
  page.evaluate(() => {
    const header = document.querySelector("header")!;
    const style = getComputedStyle(header);
    const hud = document.querySelector<HTMLElement>(".pk-hud")!.style;
    return {
      ink: style.color,
      ground: header.style.getPropertyValue("--hdr-ground") || getComputedStyle(document.documentElement).getPropertyValue("--pk-ground"),
      readout: hud.getPropertyValue("--ro-ground"),
    };
  });

const rgb = (css: string) => {
  const n = css.match(/[\d.]+/g)!.slice(0, 3).map(Number);
  return [n[0] / 255, n[1] / 255, n[2] / 255] as const;
};

/** On a dark page: the Signal ink on a veil it reads on, and the readout on its own look. Holds, not just once. */
async function expectDark(page: Page) {
  const dark = async () => {
    const c = await chrome(page);
    const ink = rgb(c.ink);
    return ink.every((v, i) => Math.abs(v - hexToRgb(BASE.ink)[i]) < 0.02) && contrast(rgb(c.ground), ink) >= 4.5 && c.readout === "";
  };
  await expect.poll(dark, { timeout: 4000 }).toBe(true);
  await page.waitForTimeout(800);
  expect(await dark()).toBe(true);
}

/** The hic stage is where the copy of the page that leaves lives: pinned in the project that runs it. */
const at = (p: string) => (project() === "chrome-hic" ? `${p}?tier=hic` : path(p));

const settled = (page: Page) => page.waitForFunction(() => !document.documentElement.dataset.transition && !document.querySelector("main")?.inert);

function backToProject(dark: string, light: string) {
  test(`Back from ${light} to the dark project before it: the chrome is dark`, async ({ page }) => {
    await page.goto(at(`/work/${dark}`));
    await settled(page);
    await page.waitForTimeout(1500);
    await page.evaluate(() => {
      document.documentElement.style.scrollBehavior = "auto";
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    await page.locator(`.pk-next__link[href^="/work/${light}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/work/${light}`));
    await settled(page);
    // On the light era's page the chrome takes its ink.
    await expect.poll(async () => (await chrome(page)).readout).not.toBe("");
    await page.waitForTimeout(1500); // a visitor reads; the stages settle

    // A corrected tier (chrome-no-hic is served hic, then overlays) makes the click a document load, so Back is restored
    // from the back-forward cache, which fires no load event.
    await page.goBack({ waitUntil: "commit" });
    await expect(page).toHaveURL(new RegExp(`/work/${dark}`));
    await expectDark(page);
  });
}

// The council's two sizes: where the page that left still lay under the chrome when the arriving page was measured.
for (const [w, h] of [[1440, 900], [390, 844]] as const)
  test.describe(`${w}x${h}`, () => {
    test.use({ viewport: { width: w, height: h } });
    for (const { dark, light } of LIGHT) backToProject(dark, light);
  });

for (const { darkEra, light } of LIGHT)
  test(`Back from ${light} to a dark era on the home page: the chrome is dark`, async ({ page }) => {
    await page.goto(at("/"));
    await page.evaluate((id) => {
      document.documentElement.style.scrollBehavior = "auto";
      const el = document.getElementById(`era-${id}`)!;
      window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY + window.innerHeight * 0.3);
    }, darkEra);
    await expectDark(page);
    await page.evaluate((slug) => document.querySelector<HTMLAnchorElement>(`main a[href^="/work/${slug}"]`)!.click(), light);
    await expect(page).toHaveURL(new RegExp(`/work/${light}`));
    await settled(page);
    await expect.poll(async () => (await chrome(page)).readout).not.toBe("");
    await page.waitForTimeout(1500); // a visitor reads; the stages settle

    // A corrected tier (chrome-no-hic is served hic, then overlays) makes the click a document load, so Back is restored
    // from the back-forward cache, which fires no load event.
    await page.goBack({ waitUntil: "commit" });
    await expect(page).toHaveURL(/\/(\?.*)?$/);
    await expectDark(page);
  });
