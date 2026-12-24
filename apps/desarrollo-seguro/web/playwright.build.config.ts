import { defineConfig, devices } from "@playwright/test";
import { ensureE2ePort } from "./scripts/e2e-port.mjs";

declare const process: { readonly env: Record<string, string | undefined> };

// Recorrido contra el BUILD (dist) con la CSP real. Separado de playwright.config.ts, que prueba el
// servidor de desarrollo (sin CSP). Puerto libre salvo que DS_E2E_PORT lo fije. CHROME_PATH, si se
// define, sustituye al navegador de Playwright (igual que el laboratorio Lighthouse; en CI no se define).
const port = await ensureE2ePort();
const origin = `https://127.0.0.1:${port}`;
const executablePath = process.env.CHROME_PATH;

export default defineConfig({
  testDir: "./e2e-build",
  forbidOnly: true,
  retries: 0,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: origin,
    ignoreHTTPSErrors: true,
    trace: "retain-on-failure",
    launchOptions: { executablePath },
    ...devices["Desktop Chrome"],
  },
  projects: [
    {
      name: "chromium-build",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "node scripts/serve-build-for-e2e.mjs",
    url: `${origin}/app/`,
    ignoreHTTPSErrors: true,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
