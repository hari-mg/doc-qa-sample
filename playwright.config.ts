import { defineConfig, devices } from "@playwright/test";

// Browser tests run against `wrangler dev` (local D1, fake model adapters): no Cloudflare account, no network.
// Six widths by two themes are driven inside the tests (e2e/layout.spec.ts); the projects below cover the two engines
// and the phone profile (SPEC layer M). Browsers live in node_modules (PLAYWRIGHT_BROWSERS_PATH=0).
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["json", { outputFile: "test-results/e2e.json" }]],
  timeout: 30_000,
  expect: { timeout: 3_000 },
  use: { baseURL: "http://127.0.0.1:8788", trace: "retain-on-failure", serviceWorkers: "block" },
  projects: [
    { name: "chromium-desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "chromium-phone", use: { ...devices["Pixel 7"] } },
    { name: "webkit-phone", use: { ...devices["iPhone 14"] } },
  ],
  webServer: {
    command: "npm run e2e:server",
    url: "http://127.0.0.1:8788/",
    reuseExistingServer: false,
    timeout: 120_000,
    env: { CI: "1", WRANGLER_SEND_METRICS: "false" },
    stdout: "ignore",
    stderr: "pipe",
  },
});
