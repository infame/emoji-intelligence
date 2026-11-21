import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.EMOJI_PORTFOLIO_ORIGIN;
if (!baseURL || !/^https?:\/\/(127\.0\.0\.1|localhost):\d+\/?$/.test(baseURL)) {
  throw new Error("Set EMOJI_PORTFOLIO_ORIGIN to the local portfolio proxy configured with the local Worker.");
}

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/mounted.browser.ts",
  use: { baseURL, ignoreHTTPSErrors: baseURL.startsWith("https:") },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-webkit", use: { ...devices["iPhone 13"],
      launchOptions: { executablePath: process.env.WEBKIT_EXECUTABLE_PATH } } },
  ],
});
