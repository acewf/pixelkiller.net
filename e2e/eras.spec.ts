import { expect, test, type Page } from "@playwright/test";
import { career } from "../src/content/career";
import { site } from "../src/content/site";
import { path } from "./helpers";

/**
 * Work told in nine eras (#29): the DOM order and numbering, the compact Roles index, deep links to
 * projects and eras, the toys by keyboard, click and tap, the rail and the readout, and the fixed chrome
 * clear of everything a visitor reads or presses. Every tier renders the same DOM, so this runs as is in
 * the css project too.
 */

const { chapters } = career;
/** The eras with a toy: those the copy gives one (Pkage has none). */
const toyed = chapters.filter((c) => c.id in site.work.eras.toys);
const projectsOf = (id: string) => {
  const main = chapters.find((c) => c.id === id)!.roles[0];
  return career.projects.filter((p) => p.role === main);
};
/** The home page with a hash, after the css project's `?tier=css`. */
const hashed = (id: string) => `${path("/")}#${id}`;
/** The scroll margin of a deep-link target: `scroll-mt-24`. */
const HEADER_MARGIN = 96;
const SIZES = [
  { name: "1440", viewport: { width: 1440, height: 900 } },
  { name: "390", viewport: { width: 390, height: 844 } },
] as const;

test.beforeEach(async ({ page }) => {
  await page.route(/umami\.undrd\.app/, (route) => route.abort());
  await page.addInitScript(() => sessionStorage.setItem("pk-intro", "1"));
});

/** Waits for the fonts and two frames: the layout a deep link lands on. */
const settled = (page: Page) =>
  page.evaluate(() => document.fonts.ready.then(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))));

test.describe("structure", () => {
  test("nine eras newest first, each project once in its era, numbered <era>.<n>", async ({ page }) => {
    await page.goto(path());
    const eras = await page.locator("#work section[data-era]").evaluateAll((els) =>
      els.map((el) => ({
        id: el.id,
        era: (el as HTMLElement).dataset.era,
        label: el.getAttribute("aria-labelledby"),
        title: el.querySelector("h3")?.getAttribute("aria-label") ?? el.querySelector("h3")?.textContent,
        rows: [...el.querySelectorAll(":scope ol > li")].map((li) => ({
          id: li.id,
          n: li.querySelector("article > p .text-accent")?.textContent,
          h4: li.querySelector("h4")?.textContent,
          liAnimated: li.getAnimations().length > 0 || getComputedStyle(li).transform !== "none",
          articleReveals: li.querySelector(":scope > article")?.classList.contains("reveal"),
        })),
      })),
    );
    expect(eras.map((e) => e.era)).toEqual(chapters.map((c) => c.id));
    expect(eras.map((e) => e.id)).toEqual(chapters.map((c) => `era-${c.id}`));
    for (const [i, e] of eras.entries()) {
      expect(e.label).toBe(`era-${chapters[i].id}-title`);
      expect(e.title?.replace(/\s+/g, " ")).toBe(chapters[i].title);
      expect(e.rows.map((r) => r.id)).toEqual(projectsOf(chapters[i].id).map((p) => `project-${p.slug}`));
    }
    const rows = eras.flatMap((e) => e.rows);
    expect(rows.map((r) => r.n)).toEqual(
      chapters.flatMap((c, ci) => projectsOf(c.id).map((_, pi) => `${String(ci + 1).padStart(2, "0")}.${pi + 1}`)),
    );
    expect(rows.map((r) => r.h4)).toEqual(career.projects.map((p) => p.title));
    // The reveal moves the article, never the anchored li.
    for (const r of rows) {
      expect(r.articleReveals, r.id).toBe(true);
      expect(r.liAnimated, r.id).toBe(false);
    }
    // The era list: a nav of nine links, newest first.
    await expect(page.getByRole("navigation", { name: site.work.eras.listLabel }).getByRole("link")).toHaveCount(9);
    expect(await page.locator(".pk-era-list a").evaluateAll((as) => as.map((a) => a.getAttribute("href")))).toEqual(
      chapters.map((c) => `#era-${c.id}`),
    );
    // Corridors are hidden and carry nothing to reach: their only text is the year odometer into the next era (1b32ebd),
    // decorative and hidden too; the corridor after the last era is empty.
    const corridors = await page.locator(".pk-corridor").all();
    expect(corridors).toHaveLength(chapters.length);
    for (const [i, c] of corridors.entries()) {
      await expect(c).toHaveAttribute("aria-hidden", "true");
      await expect(c.locator("a, button, input, [tabindex]")).toHaveCount(0);
      const children = await c.evaluate((el) => [...el.childNodes].map((n) => (n instanceof Element ? n.className : `text:${n.textContent}`)));
      expect(children).toEqual(i < chapters.length - 1 ? ["pk-odo"] : []);
    }
  });

  test("Roles is a compact index of twelve lines, folded roles marked, each linking to its era", async ({ page }) => {
    await page.goto(path());
    const lines = await page.locator("#roles ol > li").evaluateAll((lis) =>
      lis.map((li) => ({ fold: li.hasAttribute("data-fold"), href: li.querySelector("a")?.getAttribute("href"), text: li.querySelector("a")?.textContent })),
    );
    expect(lines).toHaveLength(12);
    const expected = chapters.flatMap((c) => [
      ...c.roles.map(() => ({ fold: false, href: `#era-${c.id}`, text: `Era ${String(c.n).padStart(2, "0")}, ${c.name}` })),
      ...c.also.map(() => ({ fold: true, href: `#era-${c.id}`, text: `In era ${String(c.n).padStart(2, "0")}, ${c.name}` })),
    ]);
    expect(lines).toEqual(expected);
    expect(lines.filter((l) => l.fold)).toHaveLength(3);
  });

  test("the light eras stand on their own ground and their corridors ramp to it", async ({ page }) => {
    await page.goto(path());
    const bg = (sel: string) => page.locator(sel).evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await bg("#era-nutri-ventures")).toBe("rgb(255, 243, 214)");
    expect(await bg("#era-novabase")).toBe("rgb(221, 227, 235)");
    expect(await bg("#era-gamesys")).toBe("rgba(0, 0, 0, 0)");
    const ramps = await page.locator(".pk-corridor[data-ramp]").evaluateAll((els) =>
      els.map((el) => `${(el as HTMLElement).dataset.ramp} ${(el as HTMLElement).dataset.rampEra} ${getComputedStyle(el).backgroundImage.startsWith("linear-gradient")}`),
    );
    // Leo Burnett is a light era since the colour story (#28): a yellow billboard on its own ground.
    expect(await bg("#era-leo-burnett")).not.toBe("rgba(0, 0, 0, 0)");
    const light = chapters.filter((c) => c.light).map((c) => c.id);
    expect(light).toEqual(["nutri-ventures", "leo-burnett", "novabase"]);
    expect(ramps).toEqual(light.flatMap((id) => [`dawn ${id} true`, `dusk ${id} true`]));
  });
});

test.describe("deep links", () => {
  for (const size of SIZES) {
    test.describe(size.name, () => {
      test.use({ viewport: size.viewport });
      const targets = [...career.projects.map((p) => `project-${p.slug}`), ...chapters.map((c) => `era-${c.id}`)];
      for (const id of targets) {
        test(`#${id} lands below the header on first load and after Back, with no smooth scroll`, async ({ page }) => {
          // Every scroll position from the first frame: a smooth scroll would pass through many.
          await page.addInitScript(() => {
            const w = window as unknown as { __ys: number[] };
            w.__ys = [];
            const t0 = performance.now();
            const loop = () => {
              w.__ys.push(Math.round(scrollY));
              if (performance.now() - t0 < 1500) requestAnimationFrame(loop);
            };
            requestAnimationFrame(loop);
          });
          await page.goto(hashed(`${id}`));
          await settled(page);
          const top = () => page.locator(`#${id}`).evaluate((el) => el.getBoundingClientRect().top);
          // Under the header at every size and tier: on a phone the era's scene stands in its slot in the page, so nothing
          // pins a band over the top of the screen (#28 m1).
          const MARGIN = HEADER_MARGIN;
          expect(Math.abs((await top()) - MARGIN), `first load: ${await top()}`).toBeLessThanOrEqual(2);
          await page.waitForTimeout(1600);
          const ys = await page.evaluate(() => [...new Set((window as unknown as { __ys: number[] }).__ys.filter((y) => y > 0))]);
          expect(ys.length, `scroll positions on load: ${ys.join(", ")}`).toBeLessThanOrEqual(3);
          expect(Math.abs((await top()) - MARGIN)).toBeLessThanOrEqual(2);

          await page.goto(path("/work/ledger-wallet"));
          // A page restored from the back-forward cache fires no load event.
          await page.goBack({ waitUntil: "commit" });
          await expect(page).toHaveURL(new RegExp(`#${id}$`));
          await settled(page);
          await expect.poll(async () => Math.abs((await top()) - MARGIN), { timeout: 4000 }).toBeLessThanOrEqual(2);
        });
      }
    });
  }
});

/** Each toy, with the status lines it passes through on the way to a result. */
const TRANSIENT = [site.work.eras.toys.ledger.confirming, site.work.eras.toys.gamesys.spinning];
async function activate(page: Page, id: string, how: (button: ReturnType<Page["locator"]>) => Promise<void>) {
  const button = page.locator(`#toy-${id}`);
  const status = page.locator(`#toy-${id}-status`);
  const before = await status.textContent();
  await how(button);
  await expect.poll(async () => {
    const now = await status.textContent();
    return now !== before && !TRANSIENT.includes(now ?? "");
  }, { timeout: 4000 }).toBe(true);
}

test.describe("toys", () => {
  for (const ch of toyed) {
    test(`${ch.name}: a labelled button that works by Enter, Space and click, and says what it did`, async ({ page }) => {
      await page.goto(hashed(`era-${ch.id}`));
      const button = page.locator(`#toy-${ch.id}`);
      await expect(button).toBeEnabled();
      await expect(page.locator(`#toy-${ch.id}-status`)).toHaveAttribute("role", "status");
      expect((await button.textContent())?.trim()).toBeTruthy();
      await activate(page, ch.id, async (b) => {
        await b.focus();
        await page.keyboard.press("Enter");
      });
      await activate(page, ch.id, async (b) => {
        await b.focus();
        await page.keyboard.press(" ");
      });
      await activate(page, ch.id, (b) => b.click());
    });
  }

  // A toy's label names the next action (Feed hold / Cycle start), so it carries no aria-pressed, which would contradict a
  // changing label (7cac756); its state is the polite status it is described by.
  test("the toggles report their state by label and status, the ticket pile and the certificate appear", async ({ page }) => {
    const toys = site.work.eras.toys;
    const reportsState = async (id: string, label: string) => {
      const toy = page.locator(`#toy-${id}`);
      await expect(toy).not.toHaveAttribute("aria-pressed");
      await expect(toy).toHaveAttribute("aria-describedby", `toy-${id}-status`);
      await expect(toy).toHaveAccessibleName(label);
      await expect(page.locator(`#toy-${id}-status`)).toHaveAttribute("aria-live", "polite");
    };
    // The status opens with the era's name for screen readers (sr-only), then what the toy did.
    const status = (id: string, text: string) =>
      expect(page.locator(`#toy-${id}-status`)).toHaveText(`${chapters.find((c) => c.id === id)?.name}: ${text}`);
    await page.goto(hashed("era-undrd"));
    const undrd = page.locator("#toy-undrd");
    await expect(undrd).toBeEnabled();
    await reportsState("undrd", toys.undrd.label);
    await status("undrd", toys.undrd.idle);
    await undrd.click();
    await reportsState("undrd", toys.undrd.alt);
    await status("undrd", toys.undrd.held);

    await page.locator("#toy-mobbit").scrollIntoViewIfNeeded();
    for (let i = 0; i < 7; i++) await page.locator("#toy-mobbit").click();
    await expect(page.locator(".pk-ticket")).toHaveCount(5);
    await status("mobbit", "Your number is A 038. 10 ahead of you.");

    const nova = page.locator("#toy-novabase");
    await nova.scrollIntoViewIfNeeded();
    for (let i = 0; i < 9; i++) await nova.click();
    await status("novabase", "Module 12 of 12 complete. Course complete.");
    await expect(page.locator(".pk-cert")).toBeVisible();
    await expect(nova).toHaveText(toys.novabase.alt);

    // Pkage has no toy: no button, and no empty row where one would stand.
    await expect(page.locator("#toy-pkage, #era-pkage .pk-toy-row")).toHaveCount(0);
  });

  test("each press fires pk:era-toy for the era stage", async ({ page }) => {
    await page.goto(hashed("era-leo-burnett"));
    await expect(page.locator("#toy-leo-burnett")).toBeEnabled();
    const detail = page.evaluate(
      () => new Promise((r) => window.addEventListener("pk:era-toy", (e) => r((e as CustomEvent).detail), { once: true })),
    );
    await page.locator("#toy-leo-burnett").click();
    expect(await detail).toEqual({ era: "leo-burnett", action: "car" });
  });
});

test.describe("toys by tap", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  for (const ch of toyed) {
    test(`${ch.name} works by tap`, async ({ page }) => {
      await page.goto(hashed(`era-${ch.id}`));
      await expect(page.locator(`#toy-${ch.id}`)).toBeEnabled();
      await activate(page, ch.id, (b) => b.tap());
    });
  }
});

// Below 900 px the toy leads its era's text: a row that grew on a press pushed the meta line and the title down (r2).
test.describe("toy rows keep their height", () => {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 820, height: 1180 },
  ]) {
    test(`at ${viewport.width}, no press of any toy changes its row's height, busy, settled or complete`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize(viewport);
      await page.goto(path());
      await settled(page);
      for (const ch of toyed) {
        const toy = page.locator(`#toy-${ch.id}`);
        const height = () => page.locator(`#era-${ch.id} .pk-toy-row`).evaluate((el) => (el as HTMLElement).offsetHeight);
        await toy.scrollIntoViewIfNeeded();
        await expect(toy).toBeEnabled();
        const rest = await height();
        const seen: number[] = [];
        // Novabase round its course: to complete (the certificate) and back to none.
        for (let i = 0; i < (ch.id === "novabase" ? 10 : 4); i++) {
          await toy.evaluate((el) => (el as HTMLButtonElement).click());
          seen.push(await height());
          await expect(toy).not.toHaveAttribute("data-state", /confirming|spinning/, { timeout: 4000 });
          seen.push(await height());
        }
        expect(seen, `${ch.id}: row ${rest} px at rest`).toEqual(seen.map(() => rest));
      }
    });
  }
});

test.describe("keyboard", () => {
  test("from the Work heading, Tab reaches the nine eras, then each era's toy (where it has one) and every project link, in order", async ({ page, browserName }) => {
    await page.goto(path());
    await page.locator("#work-title").evaluate((el) => {
      el.setAttribute("tabindex", "-1");
      (el as HTMLElement).focus();
    });
    // WebKit on macOS moves Tab between form controls only, as Safari does by default; Option-Tab reaches links too.
    const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
    const seen: string[] = [];
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press(tab);
      const at = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || !el.closest("#work")) return null;
        return el.id || el.getAttribute("href") || el.tagName;
      });
      if (at === null) break;
      seen.push(at);
    }
    expect(seen.slice(0, 9)).toEqual(chapters.map((c) => `#era-${c.id}`));
    const order = seen.filter((s) => s.startsWith("toy-") || s.startsWith("/work/"));
    const expected = chapters.flatMap((c) => [...(toyed.includes(c) ? [`toy-${c.id}`] : []), ...projectsOf(c.id).map((p) => `/work/${p.slug}`)]);
    expect(order.map((s) => s.replace(/\?.*$/, ""))).toEqual(expected);
  });
});

test.describe("rail and readout", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("the rail shows in Work only and marks the era under the centre; the readout names it", async ({ page }) => {
    await page.goto(path());
    // The rail duplicates the era list for sight only (7cac756): hidden from assistive tech, its links out of the tab order.
    const rail = page.locator(`nav.pk-rail[aria-label="${site.work.eras.railLabel}"]`);
    await expect(rail).toHaveAttribute("aria-hidden", "true");
    expect(await rail.locator("a").evaluateAll((as) => as.map((a) => a.getAttribute("tabindex")))).toEqual(chapters.map(() => "-1"));
    await expect(rail).toBeHidden();
    await page.goto(hashed("era-gamesys"));
    await expect(rail).toBeVisible();
    await expect(rail.locator('a[aria-current="true"]')).toHaveAttribute("href", "#era-gamesys");
    await expect(page.locator(".pk-readout")).toContainText("Era 04 / 09");
    await expect(page.locator(".pk-readout")).toContainText("Gamesys");
    await page.locator("#roles").evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + scrollY, behavior: "instant" }));
    await expect(rail).toBeHidden();
    await expect(page.locator(".pk-readout")).toContainText("cells");
  });

  test("over a light era the header and the readout take its ink", async ({ page }) => {
    await page.goto(hashed("era-novabase"));
    await settled(page);
    await page.evaluate(() => scrollBy(0, 200));
    await expect.poll(() => page.locator(".pk-header a").first().evaluate((el) => getComputedStyle(el).color)).toBe("rgb(16, 35, 63)");
    await expect.poll(() => page.locator(".pk-readout").evaluate((el) => getComputedStyle(el).color)).toBe("rgb(16, 35, 63)");
  });
});

test.describe("fixed chrome never covers a toy, a link or a row title", () => {
  for (const size of SIZES) {
    test(size.name, async ({ page }) => {
      await page.setViewportSize(size.viewport);
      await page.goto(path());
      await settled(page);
      const hits = await page.evaluate((margin) => {
        document.documentElement.style.scrollBehavior = "auto";
        const chrome = [...document.querySelectorAll<HTMLElement>(".pk-header, .pk-chrome, .pk-rail")].filter(
          (el) => getComputedStyle(el).display !== "none",
        );
        const targets = [...document.querySelectorAll<HTMLElement>("#work :is(a, button, h4):not(.pk-rail a), #roles a")];
        const out: string[] = [];
        for (const t of targets) {
          const at = t.getBoundingClientRect().top + scrollY;
          for (const y of [at - margin, at - innerHeight / 2 + t.offsetHeight / 2]) {
            window.scrollTo(0, y);
            const r = t.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) continue;
            for (const c of chrome) {
              const b = c.getBoundingClientRect();
              if (b.width === 0 || b.height === 0) continue;
              const overlap = r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top;
              if (overlap) out.push(`${t.id || t.getAttribute("href") || t.textContent?.slice(0, 30)} under ${c.className}`);
            }
          }
        }
        return [...new Set(out)];
      }, HEADER_MARGIN);
      expect(hits).toEqual([]);
    });
  }
});

test.describe("phones: each scene in its slot (#28 m1)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("every era, the hero and the close have a slot in the flow, no text lies in one, and nothing pins or masks the text", async ({ page }) => {
    await page.goto(path());
    await settled(page);
    const found = await page.evaluate(() => {
      const box = (el: Element) => {
        const r = el.getBoundingClientRect();
        return { top: r.top + scrollY, bottom: r.bottom + scrollY, left: r.left, right: r.right, height: r.height };
      };
      const slots = [...document.querySelectorAll<HTMLElement>("[data-slot]")].map((el) => ({ id: el.dataset.slot!, shown: getComputedStyle(el).display !== "none", ...box(el) }));
      const text: { text: string; top: number; bottom: number; left: number; right: number }[] = [];
      const walker = document.createTreeWalker(document.querySelector("main")!, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const t = n.textContent?.trim();
        const el = n.parentElement;
        if (!t || !el || el.closest("[aria-hidden='true'], .sr-only")) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const r = range.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) continue;
        text.push({ text: t.slice(0, 30), top: r.top + scrollY, bottom: r.bottom + scrollY, left: r.left, right: r.right });
      }
      // Nothing of the old band: no mask over an era's text, no sticky year, no band token.
      const masked = [...document.querySelectorAll<HTMLElement>("#work .pk-era, #work .pk-era *")].filter((el) => {
        const cs = getComputedStyle(el);
        return !!el.textContent?.trim() && [cs.maskImage, cs.webkitMaskImage].some((m) => m && m !== "none");
      }).length;
      // The css tier's grid plane is the floor behind the page, as the stage's fixed canvas is: it holds no scene and no text.
      const sticky = [...document.querySelectorAll<HTMLElement>("#work *:not(.pk-grid-plane__view)")].filter((el) => getComputedStyle(el).position === "sticky").length;
      const band = getComputedStyle(document.documentElement).getPropertyValue("--pk-band").trim();
      return { slots, text, masked, sticky, band };
    });
    const ids = ["hero", ...chapters.map((c) => c.id), "close"];
    const css = (await page.evaluate(() => document.documentElement.dataset.tier)) === "css";
    expect(found.slots.map((s) => s.id)).toEqual(ids);
    for (const s of found.slots) {
      // The close's slot is the stage's alone: the css tier has no fold back into the cube.
      if (css && s.id === "close") {
        expect(s.shown, s.id).toBe(false);
        continue;
      }
      expect(s.shown, s.id).toBe(true);
      expect(s.height, s.id).toBeGreaterThan(200);
      const inside = found.text.filter((t) => t.bottom > s.top + 1 && t.top < s.bottom - 1 && t.right > s.left + 1 && t.left < s.right - 1);
      expect(inside.map((t) => t.text), `text in the ${s.id} slot`).toEqual([]);
    }
    expect(found.masked, "masked era text").toBe(0);
    expect(found.sticky, "sticky elements in Work").toBe(0);
    expect(found.band).toBe("");
    if (css) {
      // The css tier's plates stand in the same slots, and its cube in the hero's.
      const plates = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>("#work section[data-era] > .pk-slot")].map((slot) => {
          const s = slot.getBoundingClientRect();
          const p = slot.querySelector(".pk-plate")!.getBoundingClientRect();
          return { id: slot.dataset.slot, inside: p.top >= s.top - 1 && p.bottom <= s.bottom + 1 && p.left >= s.left - 1 && p.right <= s.right + 1 };
        }),
      );
      expect(plates).toEqual(chapters.map((c) => ({ id: c.id, inside: true })));
      const cube = await page.evaluate(() => {
        const s = document.querySelector("[data-slot='hero']")!.getBoundingClientRect();
        const c = document.querySelector(".css-hero__stage")!.getBoundingClientRect();
        return { dx: Math.abs((c.left + c.right) / 2 - (s.left + s.right) / 2), dy: Math.abs((c.top + c.bottom) / 2 - (s.top + s.bottom) / 2), fits: c.height <= s.height };
      });
      expect(cube.dx).toBeLessThanOrEqual(1);
      expect(cube.dy).toBeLessThanOrEqual(1);
      expect(cube.fits).toBe(true);
    }
  });

  test("each toy stands right under its era's scene, so the scene is on screen when a thumb presses it", async ({ page }) => {
    await page.goto(path());
    await settled(page);
    for (const ch of toyed) {
      // Layout positions (offsetTop), not boxes: the header's reveal may still be rising when the button comes in.
      const at = await page.evaluate((id) => {
        const top = (el: HTMLElement) => {
          let y = 0;
          for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) y += e.offsetTop;
          return y;
        };
        const slot = document.querySelector<HTMLElement>(`[data-slot="${id}"]`)!;
        const button = document.getElementById(`toy-${id}`)!;
        const header = document.querySelector("header")!.getBoundingClientRect().bottom;
        const slotTop = top(slot);
        const slotBottom = slotTop + slot.offsetHeight;
        const buttonTop = top(button);
        // Where a thumb presses: the button's middle three quarters down the screen.
        const scroll = buttonTop + button.offsetHeight / 2 - innerHeight * 0.75;
        const seen = Math.min(slotBottom, scroll + innerHeight) - Math.max(slotTop, scroll + header);
        return { gap: buttonTop - slotBottom, seen: seen / slot.offsetHeight };
      }, ch.id);
      expect(at.gap, `${ch.id}: toy to scene`).toBeGreaterThanOrEqual(0);
      expect(at.gap, `${ch.id}: toy to scene`).toBeLessThanOrEqual(32);
      expect(at.seen, `${ch.id}: share of the scene on screen`).toBeGreaterThanOrEqual(0.85);
    }
  });

  test("a toy shows only while its scene's slot is on screen, and goes as the slot starts to leave", async ({ page }) => {
    // Seven toys, each out and back in with its 0.56 s exit and 0.9 s entrance.
    test.setTimeout(90_000);
    await page.goto(path());
    await settled(page);
    const header = await page.evaluate(() => document.querySelector("header")!.getBoundingClientRect().bottom);
    for (const ch of toyed) {
      /** Scrolls so the slot's top stands `dy` px below the header, less `under` of its height gone under it, then reads the toy as a thumb would find it. */
      const at = async (dy: number, under = 0) => {
        await page.evaluate(
          ([id, y, under]) => {
            const slot = document.querySelector<HTMLElement>(`[data-slot="${id}"]`)!;
            scrollTo({ top: slot.getBoundingClientRect().top + scrollY - y + under * slot.offsetHeight, behavior: "instant" });
          },
          [ch.id, header + dy, under] as const,
        );
        return () =>
          page.evaluate((id) => {
            const button = document.getElementById(`toy-${id}`)!;
            const r = button.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return { opacity: getComputedStyle(button.closest(".pk-toy-row")!).opacity, pressable: !!hit && button.contains(hit) };
          }, ch.id);
      };
      // Wholly on screen under the header: the toy is there and takes the press.
      const read = await at(8);
      await expect.poll(read, { message: `${ch.id}: slot on screen` }).toEqual({ opacity: "1", pressable: true });
      // A fifth of the slot gone under the header: the toy has gone with it.
      await expect.poll(await at(0, 0.2), { message: `${ch.id}: slot leaving` }).toEqual({ opacity: "0", pressable: false });
      // And back.
      await expect.poll(await at(8), { message: `${ch.id}: slot back` }).toEqual({ opacity: "1", pressable: true });
    }
  });

  test("the keyboard still reaches each toy, and focus brings its scene on screen with it", async ({ page }) => {
    // No smooth scroll (the page's own, off under reduced motion): focus lands at once, so there is no glide to wait out.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(path());
    await settled(page);
    const header = await page.evaluate(() => document.querySelector("header")!.getBoundingClientRect().bottom);
    for (const ch of toyed) {
      // From above and from below, as Tab and Shift+Tab would come to it.
      for (const from of ["top", "end"] as const) {
        await page.evaluate((end) => scrollTo({ top: end ? document.documentElement.scrollHeight : 0, behavior: "instant" }), from === "end");
        // Focus arrives from elsewhere, as Tab brings it: focusing the element that already has it would not scroll.
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await page.keyboard.press("Shift");
        await page.locator(`#toy-${ch.id}`).focus();
        // Focus scrolls the page smoothly: wait for it to come to rest with the whole slot under the header.
        await expect
          .poll(
            () =>
              page.evaluate(
                ([id, head]) => {
                  const slot = document.querySelector(`[data-slot="${id}"]`)!.getBoundingClientRect();
                  const row = document.getElementById(`toy-${id}`)!.closest(".pk-toy-row")!;
                  return { opacity: getComputedStyle(row).opacity, slotUnderHeader: slot.top >= head - 1, slotOnScreen: slot.bottom <= innerHeight + 1 };
                },
                [ch.id, header] as const,
              ),
            { message: `${ch.id} from the ${from}` },
          )
          .toEqual({ opacity: "1", slotUnderHeader: true, slotOnScreen: true });
      }
    }
  });

  test("on a short landscape phone, where the header scrolls away, a toy still shows with its slot", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 740, height: 360 } });
    const page = await context.newPage();
    await page.route(/umami\.undrd\.app/, (route) => route.abort());
    await page.goto(path());
    await settled(page);
    for (const ch of toyed) {
      await page.evaluate((id) => {
        const slot = document.querySelector<HTMLElement>(`[data-slot="${id}"]`)!;
        scrollTo({ top: slot.getBoundingClientRect().top + scrollY - 4, behavior: "instant" });
      }, ch.id);
      await expect.poll(() => page.locator(`#toy-${ch.id}`).evaluate((b) => (b.closest(".pk-era__toy") as HTMLElement).dataset.scene), { message: ch.id }).toBe("in");
    }
    await context.close();
  });
});
