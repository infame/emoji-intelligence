import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:8789";

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.e2e.ts",
  use: { baseURL, browserName: "chromium" },
  webServer: {
    command: "npm run dev -- --ip 127.0.0.1 --port 8789",
    url: baseURL,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
