import type { Page } from "@playwright/test";
import sharp from "sharp";

/** A crop's luminance (0..255) per pixel. */
async function luminance(png: Buffer): Promise<{ lum: Float32Array; width: number; height: number }> {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const lum = new Float32Array(info.width * info.height);
  for (let i = 0; i < lum.length; i++) lum[i] = 0.2126 * data[i * 3] + 0.7152 * data[i * 3 + 1] + 0.0722 * data[i * 3 + 2];
  return { lum, width: info.width, height: info.height };
}

/** Share of pixels brighter than ~200: the heading's light text on the dark ground. */
const brightShare = (lum: Float32Array) => lum.reduce((n, v) => n + (v > 200 ? 1 : 0), 0) / lum.length;

/** A pixel counts as changed when its luminance moved by more than this (out of 255). */
const CHANGED = 64;

/**
 * Nothing may cover the headline. The stage canvas sits above the page with pointer-events: none, so
 * elementFromPoint cannot see it. Instead crop the h1 as shown and with EVERY canvas hidden and compare
 * them pixel by pixel:
 * - the hidden crop needs at least 2% bright pixels (a contrast floor: otherwise there is nothing to measure);
 * - the shown crop keeps at least 90% of them (a dark canvas flattens the text);
 * - and few pixels may differ at all, at most a quarter as many as the text has (a light canvas, or any
 *   opaque one, repaints most of the crop, whatever its colour). The scene may add faint light over the text.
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
  const [s, h] = await Promise.all([luminance(shown), luminance(hidden)]);
  if (s.width !== h.width || s.height !== h.height) return false;
  const text = brightShare(h.lum);
  let changed = 0;
  for (let i = 0; i < h.lum.length; i++) if (Math.abs(s.lum[i] - h.lum[i]) > CHANGED) changed++;
  return text >= 0.02 && brightShare(s.lum) >= 0.9 * text && changed / h.lum.length <= 0.25 * text;
}
