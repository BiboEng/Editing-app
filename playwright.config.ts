import { defineConfig } from "@playwright/test";

const port = process.env.E2E_PORT ?? "3100";
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 2,
  retries: 0,
  reporter: [["list"]],
  outputDir: ".tmp/playwright",
  use: {
    baseURL: `http://localhost:${port}`,
    viewport: { width: 1280, height: 860 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  // The site, the worker and the stand-in AI, on their own ports with their own database. E2E_REAL_AI=1 uses your OpenRouter key instead.
  webServer: {
    command: `node tests/support/stack.mjs${process.env.E2E_DEV ? " --dev" : ""}`,
    url: `http://localhost:${port}/login`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
