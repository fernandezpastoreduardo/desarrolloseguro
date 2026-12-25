import { readdirSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { publicAuditReportV2Fixture } from "../src/public-audit-v2/report/public-audit-report-test-fixture.js";
import { E2E_ORIGIN } from "./support/e2e-origin.js";
import { serveStaticSite } from "./support/static-site.js";

// A 320, 340 y 375px ninguna página con la cabecera pública (la compartida de /app/ o la estática) desborda,
// y el botón de menú queda dentro de la cabecera.
const WIDTHS = [320, 340, 375];
const REPORT = "123e4567-e89b-42d3-a456-426614174200";
const HOST = "example.org";
const API = "**/api/desarrollo-seguro/v1/public-audit-v2";
const STATIC_ROOT = fileURLToPath(new URL("../../../../desarrollo-seguro/", import.meta.url));
const STATIC_PAGES = readdirSync(STATIC_ROOT, { recursive: true, encoding: "utf8" })
  .filter((path) => path.endsWith(".html"))
  .map((path) => `/desarrollo-seguro/${path.replaceAll("\\", "/")}`)
  .sort();
const APP_VIEWS = [
  "/app/",
  "/app/v2/",
  `/app/v2/?audit-host=${HOST}`,
  `/app/v2/?audit-report=${REPORT}&audit-host=${HOST}`,
];

async function expectHeaderToFit(page: Page, header: string, menuToggle: string) {
  await expect(page.locator(menuToggle)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
  expect(widths.scroll).toBe(widths.inner);
  const headerBox = (await page.locator(header).boundingBox())!;
  const toggleBox = (await page.locator(menuToggle).boundingBox())!;
  expect(toggleBox.x + toggleBox.width).toBeLessThanOrEqual(headerBox.x + headerBox.width);
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await serveStaticSite(page);
  await page.route(`${API}/reports/${REPORT}`, (route) => route.fulfill({ json: publicAuditReportV2Fixture("complete") }));
  await page.route(`${API}/domains/${HOST}/history`, (route) => route.fulfill({
    json: [{ reportId: REPORT, hostname: HOST, status: "complete", completedAt: "2026-12-15T10:01:00.000Z", score: 61, methodology: "previous", provisionalHttpNote: false }],
  }));
});

for (const width of WIDTHS) {
  for (const view of APP_VIEWS) {
    test(`the shared header does not overflow at ${width}px in ${view}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      await page.goto(view);
      await page.waitForLoadState("networkidle");
      await expectHeaderToFit(page, ".ds-public-shell-header", ".ds-public-shell-header__menu-toggle");
    });
  }

  for (const path of STATIC_PAGES) {
    test(`the static header does not overflow at ${width}px in ${path}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      await page.goto(`${E2E_ORIGIN}${path}`);
      await expectHeaderToFit(page, ".site-header", ".mobile-nav-toggle");
    });
  }
}
