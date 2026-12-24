import { expect, test } from "@playwright/test";
import { SCORE_V3_COPY } from "../src/public-audit-v2/copy/score-v3-copy.js";
import { E2E_HOST } from "./support/e2e-origin.js";
import { prepareReportShotsPage } from "./support/report-shots.js";

// T6-1b: chip «Metodología anterior» en el historial mixto. La API se simula con page.route; solo se admiten peticiones al host local.
// DS_E2E_SHOTS_DIR (opcional) guarda capturas fuera del repositorio.
const HOST = "example.org";
const API = "**/api/desarrollo-seguro/v1/public-audit-v2";
const VIEWPORTS = [{ name: "movil", width: 390, height: 844 }, { name: "escritorio", width: 1440, height: 900 }] as const;
const SCHEMES = ["light", "dark"] as const;

const HISTORY = [
  { reportId: "123e4567-e89b-42d3-a456-426614174200", hostname: HOST, status: "complete", completedAt: "2026-12-20T09:44:00.000Z", score: 61, methodology: "current", provisional: false, provisionalHttpNote: false },
  { reportId: "123e4567-e89b-42d3-a456-426614174201", hostname: HOST, status: "complete", completedAt: "2026-11-14T08:03:00.000Z", score: 48, methodology: "previous", provisional: false, provisionalHttpNote: false },
  { reportId: "123e4567-e89b-42d3-a456-426614174202", hostname: HOST, status: "incomplete", completedAt: "2026-10-02T17:10:00.000Z", score: null, methodology: "previous", provisional: false, provisionalHttpNote: false },
];

for (const { name, width, height } of VIEWPORTS) {
  for (const colorScheme of SCHEMES) {
    test(`historial mixto con «Metodología anterior» (${name}, ${colorScheme})`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme, viewport: { width, height } });
      const page = await context.newPage();
      const hosts = new Set<string>();
      page.on("request", (request) => hosts.add(new URL(request.url()).host));
      const shotsDir = process.env.DS_E2E_SHOTS_DIR;
      if (shotsDir) await prepareReportShotsPage(page);
      await page.route(`${API}/domains/${HOST}/history`, (route) => route.fulfill({ json: HISTORY }));
      await page.goto("/app/v2/?view=history");
      await page.getByLabel("Dominio").fill(HOST);
      await page.getByRole("button", { name: "Buscar informes" }).click();
      const items = page.getByRole("list", { name: `Informes de ${HOST}` }).getByRole("listitem");
      await expect(items).toHaveCount(3);
      await expect(items.nth(0)).not.toContainText(SCORE_V3_COPY.previousMethodologyLabel);
      await expect(items.nth(1)).toContainText(SCORE_V3_COPY.previousMethodologyLabel);
      await expect(items.nth(2)).not.toContainText(SCORE_V3_COPY.previousMethodologyLabel);
      await expect(page.getByText(SCORE_V3_COPY.previousMethodologyText)).toHaveCount(0);
      expect(await page.locator("a[href^='#']").count()).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
      if (shotsDir) await page.screenshot({ path: `${shotsDir}/history-metodologia-${name}-${colorScheme}.png`, animations: "disabled", fullPage: true });
      expect([...hosts]).toEqual([E2E_HOST]);
      await context.close();
    });
  }
}
