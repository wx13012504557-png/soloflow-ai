import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";

const systemChrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const executablePath = process.env.SOLOFLOW_TEST_BROWSER || (process.platform === "win32" && existsSync(systemChrome) ? systemChrome : undefined);

export default defineConfig({
  testDir: "./tests",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: "list",
  use: {
    baseURL: process.env.SOLOFLOW_TEST_URL ?? "http://127.0.0.1:3100",
    browserName: "chromium",
    launchOptions: { executablePath },
    trace: "retain-on-failure",
    actionTimeout: 14_000,
    navigationTimeout: 30_000,
  },
});
