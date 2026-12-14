import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  timeout: 60_000,
  // Show a readable list in the terminal and an HTML report you can open afterwards.
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://localhost:3100",
    trace: "retain-on-failure", // step-by-step recording when a test fails
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Playwright starts the app by itself before the tests run.
  webServer: {
    command: "npx next dev --port 3100",
    url: "http://localhost:3100/setup",
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
