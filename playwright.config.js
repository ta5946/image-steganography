/**
 * Browser tests: runs the page on a local server and drives it in real browsers.
 * Run "npx playwright install" once to download the browsers, then "npm run test:e2e".
 */

import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  use: { baseURL: "http://localhost:8123" },
  webServer: {
    command: "python3 -m http.server 8123",
    url: "http://localhost:8123",
    reuseExistingServer: true,
    stderr: "ignore",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], channel: process.env.CHROME_CHANNEL } },
    { name: "firefox", use: devices["Desktop Firefox"] },
    { name: "webkit", use: devices["Desktop Safari"] },
    { name: "phone", use: { ...devices["Pixel 7"], channel: process.env.CHROME_CHANNEL } },
  ],
});
