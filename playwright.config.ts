import { defineConfig, devices } from "@playwright/test";

// A production build served by `next start` on its own port, so a dev server or any
// other local site is never touched. `npm run e2e` builds first.
const PORT = 3210;
// Playwright turns the back-forward cache off by default; the bfcache test needs it on.
const BFCACHE = { ignoreDefaultArgs: ["--disable-back-forward-cache"] };

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: [["list"]],
  use: { baseURL: `http://127.0.0.1:${PORT}` },
  webServer: {
    command: `npm run build && npm run start -- -p ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
    timeout: 300_000,
  },
  projects: [
    // The installed Google Chrome (158): Playwright's bundled Chromium may predate html-in-canvas.
    { name: "chrome-hic", use: { ...devices["Desktop Chrome"], channel: "chrome", launchOptions: BFCACHE } },
    {
      name: "chrome-no-hic",
      use: {
        ...devices["Desktop Chrome"],
        channel: "chrome",
        launchOptions: { ...BFCACHE, args: ["--disable-blink-features=CanvasDrawElement"] },
      },
    },
    // Needs `npx playwright install firefox webkit`.
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
    // Chrome again, with ?tier=css on every visit (see e2e/tiers.spec.ts).
    { name: "css", use: { ...devices["Desktop Chrome"], channel: "chrome", launchOptions: BFCACHE } },
  ],
});
