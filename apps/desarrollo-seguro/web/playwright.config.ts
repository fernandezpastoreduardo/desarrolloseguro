import { defineConfig, devices } from "@playwright/test";
import { ensureE2ePort } from "./scripts/e2e-port.mjs";

// Una sola vez por ejecución: fija DS_E2E_PORT (explícito o libre) antes de cargar el origen de los e2e,
// de modo que servidor web, pruebas y workers usen el mismo puerto.
const e2ePort = await ensureE2ePort();
const { E2E_ORIGIN } = await import("./e2e/support/e2e-origin.ts");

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
    command: `pnpm run dev --host 127.0.0.1 --port ${e2ePort} --strictPort`,
    url: PORTAL_BASE_URL,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
