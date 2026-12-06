import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  expect: { timeout: 10_000 },
  forbidOnly: Boolean(process.env.CI),
  fullyParallel: false,
  globalSetup: "./e2e/global-setup.mjs",
  globalTeardown: "./e2e/global-teardown.mjs",
  outputDir: "test-results/playwright",
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  retries: 0,
  testDir: "./e2e",
  timeout: 30_000,
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://127.0.0.1:3100",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    viewport: { height: 844, width: 390 },
  },
  webServer: {
    command: "node e2e/support/start-server.mjs",
    reuseExistingServer: false,
    timeout: 120_000,
    url: "http://127.0.0.1:3100/api/health",
  },
  workers: 1,
});
