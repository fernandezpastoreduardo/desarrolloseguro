import { expect, test } from "@playwright/test";
import { E2E_HOST } from "./support/e2e-origin.js";
import { prepareReportShotsPage } from "./support/report-shots.js";

// R1: pasados 90 días el enlace del informe muestra solo el resumen. API simulada con page.route.
// DS_E2E_SHOTS_DIR (opcional) guarda capturas fuera del repositorio.
const HOST = "example.org";
const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";
const HASH = "d6d72874e1ad8b7bb76c09c1bf406e58e4db50fb36afcd80e6063937db6c0f28";
const API = `**/api/desarrollo-seguro/v1/public-audit-v2/reports/${REPORT_ID}`;
const URL_PATH = `/app/v2/?audit-report=${REPORT_ID}&audit-host=${HOST}`;
const VIEWPORTS = [{ name: "movil", width: 390, height: 844 }, { name: "escritorio", width: 1440, height: 900 }] as const;
const SCHEMES = ["light", "dark"] as const;
const SUMMARY = {
  contractVersion: "public-audit-report-summary-v1", reportId: REPORT_ID, hostname: HOST, status: "incomplete",
  completedAt: "2026-09-01T10:00:00.000Z", summaryCode: "accredited_findings", score: 64, methodology: "current",
  scoreNote: "provisional", reportSha256: HASH,
};

for (const { name, width, height } of VIEWPORTS) {
  for (const colorScheme of SCHEMES) {
    test(`resumen de un informe de más de 90 días (${name}, ${colorScheme})`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme, viewport: { width, height } });
      const page = await context.newPage();
      const hosts = new Set<string>();
      page.on("request", (request) => hosts.add(new URL(request.url()).host));
      const shotsDir = process.env.DS_E2E_SHOTS_DIR;
      if (shotsDir) await prepareReportShotsPage(page);
      await page.route(API, (route) => route.fulfill({ status: 404, json: { message: "public_audit_v2_report_not_found" } }));
      await page.route(`${API}/summary`, (route) => route.fulfill({ json: SUMMARY }));
      await page.goto(URL_PATH);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Resumen del informe de ${HOST}`);
      await expect(page.getByRole("main")).toContainText("Evaluación global: 64 de 100");
      await expect(page.getByRole("main")).toContainText(HASH);
      await expect(page.getByRole("main")).toContainText("no permite reconstruir la evidencia eliminada");
      expect(await page.locator("a[href^='#']").count()).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
      if (shotsDir) await page.screenshot({ path: `${shotsDir}/resumen-${name}-${colorScheme}.png`, animations: "disabled", fullPage: true });
      expect([...hosts]).toEqual([E2E_HOST]);
      await context.close();
    });
  }
}

test("enlace sin informe ni resumen: no encontrado", async ({ page }) => {
  await page.route(API, (route) => route.fulfill({ status: 404, json: {} }));
  await page.route(`${API}/summary`, (route) => route.fulfill({ status: 404, json: {} }));
  await page.goto(URL_PATH);
  await expect(page.getByRole("alert")).toContainText("No se encontró el informe solicitado.");
});
