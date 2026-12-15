import { existsSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import config from "../../next.config";

/** The request next.config.ts aliases: Next's client entry imports its polyfills by this literal path. */
const POLYFILLS = "../build/polyfills/polyfill-module";

describe("Next's polyfill module, replaced by src/lib/polyfills.ts", () => {
  it("is still imported by Next's client entry with exactly the request the alias matches", () => {
    // A Next upgrade that moves or renames the import would silently ship its polyfills again.
    const entry = readFileSync("node_modules/next/dist/esm/client/app-globals.js", "utf8");
    const imports = [...entry.matchAll(/^import\s+["']([^"']+)["'];?$/gm)].map((m) => m[1]);
    expect(imports).toEqual([POLYFILLS]);
  });

  it("is aliased to the local module, which exists", () => {
    const alias = config.turbopack?.resolveAlias?.[POLYFILLS];
    expect(alias).toBe("./src/lib/polyfills.ts");
    expect(existsSync(alias as string)).toBe(true);
  });

  describe("the local module", () => {
    const canParse = Object.getOwnPropertyDescriptor(URL, "canParse");
    afterEach(() => {
      if (canParse) Object.defineProperty(URL, "canParse", canParse);
      vi.resetModules();
    });

    it("shims URL.canParse where the browser lacks it", async () => {
      Reflect.deleteProperty(URL, "canParse");
      expect("canParse" in URL).toBe(false);
      await import("./polyfills");
      expect(URL.canParse("https://pixelkiller.net/work")).toBe(true);
      expect(URL.canParse("/work", "https://pixelkiller.net")).toBe(true);
      expect(URL.canParse("not a url")).toBe(false);
    });

    it("leaves a native URL.canParse alone", async () => {
      const native = URL.canParse;
      await import("./polyfills");
      expect(URL.canParse).toBe(native);
    });
  });
});
