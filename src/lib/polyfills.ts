/**
 * The polyfills the app ships in place of Next's `polyfill-module` (next.config.ts `turbopack.resolveAlias`). Next's
 * covers browsers older than its own supported floor (Chrome and Edge 111, Firefox 111, Safari 16.4:
 * node_modules/next/dist/shared/lib/modern-browserslist-target.js): `trimStart`, `trimEnd`, `Symbol.description`,
 * `flat`, `flatMap`, `Promise.finally`, `Object.fromEntries`, `Array.at` and `Object.hasOwn` are native on that floor.
 * Only `URL.canParse` is not (Chrome 120, Firefox 115, Safari 17), and Next's client calls it
 * (shared/lib/normalized-asset-prefix), so its shim stays. polyfills.test.ts fails if a Next upgrade stops importing
 * the module this replaces.
 */
if (!("canParse" in URL)) {
  (URL as { canParse(url: string | URL, base?: string | URL): boolean }).canParse = (url, base) => {
    try {
      return !!new URL(url, base);
    } catch {
      return false;
    }
  };
}

export {};
