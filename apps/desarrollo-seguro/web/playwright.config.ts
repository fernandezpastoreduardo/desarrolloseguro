import { defineConfig, devices } from "@playwright/test";
import { E2E_ORIGIN, E2E_PORT } from "./e2e/support/e2e-origin.js";

const PORTAL_BASE_URL = `${E2E_ORIGIN}/app/`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  globalSetup: "./e2e/home-static-global-setup.mjs",
  workers: 1,
  reporter: "list",
  use: {
    baseURL: PORTAL_BASE_URL,
    trace: "retain-on-failure",
    ...devices["Desktop Chrome"],
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: `pnpm run dev --host 127.0.0.1 --port ${E2E_PORT} --strictPort`,
    url: PORTAL_BASE_URL,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
