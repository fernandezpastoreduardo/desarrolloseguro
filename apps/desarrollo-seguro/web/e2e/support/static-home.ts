import { test, type Page } from "@playwright/test";
import { E2E_ORIGIN } from "./e2e-origin.js";

// La home estática la publica el globalSetup (home-static-global-setup.mjs) en test-results/home-e2e; Vite solo sirve /app/.
export const HOME_URL = `${E2E_ORIGIN}/desarrollo-seguro/`;
const HOME_BUILD_DIRECTORY = "home-e2e";

export async function serveStaticHome(page: Page) {
  const buildRoot = `${test.info().project.outputDir}/${HOME_BUILD_DIRECTORY}`;
  await page.context().addCookies([{
    name: "ds-first-entry-notice-dismissed",
    value: "1",
    url: `${E2E_ORIGIN}/`,
    sameSite: "Lax",
  }]);
  await page.route(`${E2E_ORIGIN}/desarrollo-seguro/**`, async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    await route.fulfill({ path: `${buildRoot}${pathname.endsWith("/") ? `${pathname}index.html` : pathname}` });
  });
  await page.route("**/app/assets/site-*.css", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    await route.fulfill({ path: `${buildRoot}/assets/${pathname.slice(pathname.lastIndexOf("/") + 1)}` });
  });
}
