import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:8789";

export default defineConfig({
  testDir: "./e2e",
  // Native paste tests across browser engines share the host clipboard.
  workers: 1,
  testMatch: "**/*.e2e.ts",
  use: { baseURL },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    {
      name: "webkit",
      testMatch: ["**/lighthouse.e2e.ts", "**/detail-focus.e2e.ts", "**/explorer-input.e2e.ts", "**/writing-input.e2e.ts", "**/clipboard-actions.e2e.ts"],
      use: {
        browserName: "webkit",
        launchOptions: { executablePath: process.env.WEBKIT_EXECUTABLE_PATH },
      },
    },
  ],
  webServer: {
    command: "npm run dev -- --ip 127.0.0.1 --port 8789",
    url: baseURL,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
