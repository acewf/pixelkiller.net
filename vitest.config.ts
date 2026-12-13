import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  // e2e/ is Playwright's (`npm run e2e`); vitest must not try to run it.
  test: { exclude: [...configDefaults.exclude, "e2e/**"] },
});
