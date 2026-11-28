import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/browser",
  workers: 1,
  timeout: 90000,
  use: {
    actionTimeout: 10000,
    baseURL: "http://127.0.0.1:5173",
    browserName: "chromium",
    channel: "msedge",
    headless: true,
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run dev:demo",
    url: "http://127.0.0.1:5173/__demo/config",
    reuseExistingServer: true,
    timeout: 120000,
  },
  reporter: "list",
});
