import type { Page } from "@playwright/test";
import sharp from "sharp";

/** Share of pixels whose luminance is above ~200: the heading's light text on the dark ground. */
async function brightShare(png: Buffer): Promise<number> {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = info.width * info.height;
  let bright = 0;
  for (let i = 0; i < px; i++) {
    const lum = 0.2126 * data[i * 3] + 0.7152 * data[i * 3 + 1] + 0.0722 * data[i * 3 + 2];
    if (lum > 200) bright++;
  }
  return bright / px;
}

/**
 * Nothing may cover the headline. The stage canvas sits above the page with pointer-events: none, so
 * elementFromPoint cannot see it. Instead count bright (text) pixels in an h1 crop as shown, and with
 * EVERY canvas hidden. A canvas that flattens the text removes bright pixels; the scene may only add some.
 * The hidden crop must itself hold at least 2% bright pixels, or the measure proves nothing.
 */
export async function headingIsVisible(page: Page, selector = "main h1"): Promise<boolean> {
  const h1 = page.locator(selector).first();
  const shown = await h1.screenshot({ animations: "disabled" });
  await page.evaluate(() => {
    const style = document.createElement("style");
    style.id = "pk-hide";
    style.textContent = "canvas { visibility: hidden !important; }";
    document.head.append(style);
  });
  const hidden = await h1.screenshot({ animations: "disabled" });
  await page.evaluate(() => document.getElementById("pk-hide")?.remove());
  const [s, h] = await Promise.all([brightShare(shown), brightShare(hidden)]);
  return h >= 0.02 && s >= 0.9 * h;
}
