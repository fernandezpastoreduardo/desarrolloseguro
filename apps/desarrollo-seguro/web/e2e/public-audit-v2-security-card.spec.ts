import { expect, test } from "@playwright/test";
import { reportWithScoreV3 } from "../src/public-audit-v2/report/blocks/verdict-score-v3-fixtures.js";
import { E2E_HOST } from "./support/e2e-origin.js";
import { prepareReportShotsPage } from "./support/report-shots.js";

// Tarjeta «Seguridad» de «Notas por partes». La API se simula con page.route; solo se admiten peticiones al host local.
// DS_E2E_SHOTS_DIR (opcional) guarda capturas fuera del repositorio.
const HOST = "example.org";
const REPORT = "123e4567-e89b-42d3-a456-426614174200";
const API = "**/api/desarrollo-seguro/v1/public-audit-v2";
const VIEWPORTS = [{ name: "movil", width: 390, height: 844 }, { name: "escritorio", width: 1440, height: 900 }] as const;
const VERSION = "public-audit-security-dimension-v1";

const CASES = [
  {
    id: "medida", dimension: { policyVersion: VERSION, evaluation: "scored", score: 95, measured: 3, applicable: 6 },
    texts: ["Provisional", "3 de 6 comprobaciones resueltas.", "No cuenta en la nota global todavía"],
  },
  {
    id: "no-evaluada", dimension: { policyVersion: VERSION, evaluation: "scored", score: null, measured: 2, applicable: 6 },
    texts: ["No evaluada", "Nota provisional no disponible."],
  },
  {
    id: "no-aplica", dimension: { policyVersion: VERSION, evaluation: "not_applicable", score: null, measured: 0, applicable: 0 },
    texts: ["No aplica"],
  },
] as const;

for (const item of CASES) {
  for (const { name, width, height } of VIEWPORTS) {
    for (const colorScheme of ["light", "dark"] as const) {
      test(`tarjeta Seguridad «${item.id}» (${name}, ${colorScheme})`, async ({ browser }) => {
        const context = await browser.newContext({ colorScheme, viewport: { width, height } });
        const page = await context.newPage();
        const hosts = new Set<string>();
        page.on("request", (request) => hosts.add(new URL(request.url()).host));
        const shotsDir = process.env.DS_E2E_SHOTS_DIR;
        if (shotsDir) await prepareReportShotsPage(page);
        const report = { ...reportWithScoreV3({ score: 70 }), securityDimension: item.dimension };
        await page.route(`${API}/reports/${REPORT}`, (route) => route.fulfill({ json: report }));
        await page.goto(`/app/v2/?audit-report=${REPORT}&audit-host=${HOST}`);
        await expect(page.getByRole("heading", { level: 1, name: HOST })).toBeVisible();
        const card = page.locator('.ds-dimension-summary__item[data-dimension="security"]');
        for (const text of item.texts) await expect(card.getByText(text, { exact: true })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
        // Ningún elemento de la tarjeta se sale de su caja.
        expect(await card.evaluate((element) => element.scrollWidth <= element.clientWidth &&
          [...element.querySelectorAll("*")].filter((child) => !child.matches(".ds-dimension-summary__separator"))
            .every((child) => child.getBoundingClientRect().right <= element.getBoundingClientRect().right + 0.5))).toBe(true);
        if (shotsDir) {
          await page.locator(".ds-dimension-summary").screenshot({ path: `${shotsDir}/seguridad-${item.id}-${name}-${colorScheme}.png` });
        }
        expect([...hosts]).toEqual([E2E_HOST]);
        await context.close();
      });
    }
  }
}

// Bandera apagada: el informe no trae `securityDimension` y la fila sigue como «Previsto». Bandera encendida con rúbrica V3:
// la nota global ya incluye Seguridad y no aparece el aviso «No cuenta en la nota global todavía».
for (const { name, width, height } of VIEWPORTS) {
  test(`tarjeta Seguridad con la bandera apagada (${name})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.route(`${API}/reports/${REPORT}`, (route) => route.fulfill({ json: reportWithScoreV3({ score: 70 }) }));
    await page.goto(`/app/v2/?audit-report=${REPORT}&audit-host=${HOST}`);
    await expect(page.getByRole("heading", { level: 1, name: HOST })).toBeVisible();
    const card = page.locator('.ds-dimension-summary__item[data-dimension="security"]');
    await expect(card.getByText("Previsto", { exact: true })).toBeVisible();
    await expect(card.getByText("Medida", { exact: true })).toHaveCount(0);
    const shotsDir = process.env.DS_E2E_SHOTS_DIR;
    if (shotsDir) await page.locator(".ds-dimension-summary").screenshot({ path: `${shotsDir}/seguridad-apagada-${name}.png` });
  });

  test(`tarjeta Seguridad medida en un informe V3 (${name})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const base = reportWithScoreV3({ score: 70 });
    const report = {
      ...base,
      rubricVersion: "public-audit-rubric-v3",
      rubric: { ...base.rubric, rubricVersion: "public-audit-rubric-v3" },
      score: { ...base.score, rubricVersion: "public-audit-rubric-v3" },
      securityDimension: { policyVersion: VERSION, evaluation: "scored", score: 95, measured: 6, applicable: 6 },
    };
    await page.route(`${API}/reports/${REPORT}`, (route) => route.fulfill({ json: report }));
    await page.goto(`/app/v2/?audit-report=${REPORT}&audit-host=${HOST}`);
    await expect(page.getByRole("heading", { level: 1, name: HOST })).toBeVisible();
    const card = page.locator('.ds-dimension-summary__item[data-dimension="security"]');
    await expect(card).toContainText("Seguridad: 95 de 100");
    await expect(card.locator(".ds-dimension-summary__meter")).toBeVisible();
    await expect(card.getByText("No cuenta en la nota global todavía", { exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
    const shotsDir = process.env.DS_E2E_SHOTS_DIR;
    if (shotsDir) await page.locator(".ds-dimension-summary").screenshot({ path: `${shotsDir}/seguridad-v3-${name}.png` });
  });
}
