import { expect, test } from "@playwright/test";
import type { PublicAuditPerformanceMeasurementV1 } from "@desarrolloseguro/core/public-audit-performance-measurement-v1";
import { PERFORMANCE_APPROVED_COPY } from "../src/public-audit-v2/copy/performance-copy.js";
import { PERFORMANCE_CASES } from "../src/public-audit-v2/report/blocks/performance-fixtures.js";
import { publicAuditReportV2Fixture } from "../src/public-audit-v2/report/public-audit-report-test-fixture.js";
import { E2E_HOST } from "./support/e2e-origin.js";
import { prepareReportShotsPage } from "./support/report-shots.js";

// F1b: informe V2 completo con el bloque «Cuánto tarda en cargar» registrado (orden 100). La API se simula con page.route;
// solo se admiten peticiones al host local. DS_E2E_SHOTS_DIR (opcional) guarda capturas de página completa fuera del repo.
const HOST = "example.org";
const REPORT = "123e4567-e89b-42d3-a456-426614174200";
const API = "**/api/desarrollo-seguro/v1/public-audit-v2";
const VIEWPORTS = [{ name: "movil", width: 390, height: 844 }, { name: "escritorio", width: 1440, height: 900 }] as const;
const SCHEMES = ["light", "dark"] as const;
const CASES = [
  { id: "dos-perfiles", state: "Medido", bars: true, rows: PERFORMANCE_CASES.both },
  { id: "un-perfil", state: "Incompleto", bars: false, rows: PERFORMANCE_CASES.budget },
] as const;

// Sin barras comparativas: una sola cifra global (single-score); `bars` solo distingue perfil completo de incompleto.
// El cliente valida el informe con el parser del contrato: cada fila de rendimiento debe citar una evidencia del informe.
function reportWithRealEvidence(rows: () => PublicAuditPerformanceMeasurementV1[]) {
  const base = publicAuditReportV2Fixture("complete");
  const refs = base.evidence.map(({ evidenceRef }) => evidenceRef);
  return { ...base, performanceMeasurements: rows().map((row, index) => ({ ...row, evidenceRef: refs[index] ?? refs[0]! })) };
}

for (const item of CASES) {
  for (const { name, width, height } of VIEWPORTS) {
    for (const colorScheme of SCHEMES) {
      test(`informe con rendimiento «${item.id}» (${name}, ${colorScheme})`, async ({ browser }) => {
        const context = await browser.newContext({ colorScheme, viewport: { width, height } });
        const page = await context.newPage();
        const hosts = new Set<string>();
        page.on("request", (request) => hosts.add(new URL(request.url()).host));
        const shotsDir = process.env.DS_E2E_SHOTS_DIR;
        if (shotsDir) await prepareReportShotsPage(page);
        await page.route(`${API}/reports/${REPORT}`, (route) => route.fulfill({ json: reportWithRealEvidence(item.rows) }));
        await page.goto(`/app/v2/?audit-report=${REPORT}&audit-host=${HOST}`);
        await expect(page.getByRole("heading", { level: 1, name: HOST })).toBeVisible();
        const block = page.getByRole("region", { name: "Cuánto tarda en cargar" });
        await expect(block).toBeVisible();
        await expect(block.locator(".ds-report-block__badges")).toContainText(item.state);
        await expect(block.locator(".ds-performance__comparison")).toHaveCount(0);
        await expect(block.getByText(PERFORMANCE_APPROVED_COPY.scaleNote)).toHaveCount(0);
        await expect(block.getByText(PERFORMANCE_APPROVED_COPY.globalNote)).toHaveCount(1);
        await expect(block.locator(".ds-metric-tile").getByText("Sin dato", { exact: true })).toHaveCount(item.bars ? 0 : 6);
        await expect(block.locator("details")).not.toHaveAttribute("open", "");
        expect(await page.locator("a[href^='#']").count()).toBe(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
        if (shotsDir) {
          await page.screenshot({ path: `${shotsDir}/informe-${item.id}-${name}-${colorScheme}.png`, fullPage: true, animations: "disabled" });
          await block.screenshot({ path: `${shotsDir}/bloque-${item.id}-${name}-${colorScheme}.png`, animations: "disabled" });
        }
        expect([...hosts]).toEqual([E2E_HOST]);
        await context.close();
      });
    }
  }
}

test("sin performanceMeasurements el informe completo no muestra el bloque", async ({ page }) => {
  await page.route(`${API}/reports/${REPORT}`, (route) => route.fulfill({ json: publicAuditReportV2Fixture("complete") }));
  await page.goto(`/app/v2/?audit-report=${REPORT}&audit-host=${HOST}`);
  await expect(page.getByRole("heading", { level: 1, name: HOST })).toBeVisible();
  await expect(page.locator("#performance")).toHaveCount(0);
});
