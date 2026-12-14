import { expect, test } from "@playwright/test";

// Runs in the chrome-no-gpu project only (Chrome with --disable-gpu): there is no WebGL2 that performs.
test("the probe finds no WebGL and the css hero shows, with no context on the page", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __attached: string[] };
    w.__attached = [];
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (this.isConnected && /webgl/.test(type)) w.__attached.push(type);
      return (original as (...a: unknown[]) => unknown).call(this, type, ...rest) as never;
    } as typeof original;
  });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-detected", "css");
  await expect(page.locator("html")).toHaveAttribute("data-gl", "off");
  await expect(page.locator(".css-hero")).toBeVisible();
  expect(await page.locator(".css-hero").evaluate((el) => getComputedStyle(el).display)).toBe("block");
  await page.waitForTimeout(1500); // past the scene's idle mount
  expect(await page.evaluate(() => (window as unknown as { __attached: string[] }).__attached)).toEqual([]);
});
