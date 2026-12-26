import { expect, test, type Browser, type Page } from "@playwright/test";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core";
import { REPORT_NOTES_COPY } from "../src/public-audit-v2/copy/report-notes-copy.js";
import {
  reportAsSeenInProduction,
  reportWithoutRejectControl,
  reportWithScoreV3NotEvaluated,
  reportWithStorageBeforeAndAfterReject,
} from "../src/public-audit-v2/report/blocks/production-report-fixtures.js";
import { reportWithScoreV3 } from "../src/public-audit-v2/report/blocks/verdict-score-v3-fixtures.js";
import { getCauseLabel, getLimitationLabel } from "../src/public-audit-v2/report/public-audit-report-copy.js";
import { E2E_HOST } from "./support/e2e-origin.js";

// LOTE4B: textos vistos en informes reales de producción. La API se simula con page.route.
const HOST = "example.org";
const REPORT = "123e4567-e89b-42d3-a456-426614174200";
const API = "**/api/desarrollo-seguro/v1/public-audit-v2";

async function openReport(browser: Browser, report: PublicAuditPublishedReportV2, view?: "cookies" | "conexiones") {
  const context = await browser.newContext({ colorScheme: "light", viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const hosts = new Set<string>();
  page.on("request", (request) => hosts.add(new URL(request.url()).host));
  await page.route(`${API}/reports/${REPORT}`, (route) => route.fulfill({ json: report }));
  await page.goto(`/app/v2/?audit-report=${REPORT}&audit-host=${HOST}${view ? `&audit-view=${view}` : ""}`);
  await expect(page.locator("h1")).toHaveText(view ? { cookies: "Cookies y aviso", conexiones: "Con quién se conecta" }[view] : HOST);
  return { context, page, hosts };
}

const block = (page: Page, name: string) => page.getByRole("region", { name });
const coverage = (page: Page) => block(page, "Qué pudimos comprobar y qué no");

test("«Metodología anterior» solo en informes antiguos", async ({ browser }) => {
  const current = await openReport(browser, reportWithScoreV3({ score: 90 }));
  await expect(current.page.getByText("Metodología anterior")).toHaveCount(0);
  await current.context.close();
  const previous = await openReport(browser, reportAsSeenInProduction());
  await expect(previous.page.getByText("Metodología anterior").first()).toBeVisible();
  expect([...previous.hosts]).toEqual([E2E_HOST]);
  await previous.context.close();
});

test("un solo criterio de observación esencial", async ({ browser }) => {
  const { context, page } = await openReport(browser, reportAsSeenInProduction());
  await expect(page.getByText("Algunas observaciones esenciales no pudieron completarse")).toHaveCount(0);
  await expect(coverage(page)).toContainText("Observaciones esenciales completas");
  await context.close();
});

test("sin terceros con la red medida no dice «No evaluable»", async ({ browser }) => {
  const { context, page } = await openReport(browser, reportAsSeenInProduction(), "conexiones");
  const flows = block(page, "Datos y destinatarios");
  await expect(flows).toContainText(REPORT_NOTES_COPY.noThirdPartyConnections);
  await expect(flows).not.toContainText("No evaluable");
  await context.close();
});

test("el análisis asistido es un límite y no hay recuento de cero controles", async ({ browser }) => {
  const { context, page } = await openReport(browser, reportAsSeenInProduction());
  const assisted = getCauseLabel("assisted_analysis_not_available");
  await expect(coverage(page).locator(".ds-coverage__limitations li", { hasText: assisted })).toBeVisible();
  await expect(coverage(page)).not.toContainText("Hay pasos que todavía no se han podido observar");
  await expect(page.getByText("0 controles con observaciones públicas")).toHaveCount(0);
  await context.close();
});

test("aceptar y retirar no ejecutados no son un fallo de esta vez", async ({ browser }) => {
  const { context, page } = await openReport(browser, reportAsSeenInProduction(), "cookies");
  // Una sola línea en lugar de dos tarjetas «No medido»; no son un fallo de esta vez.
  for (const phase of ["accepted", "withdrawn"]) await expect(page.locator(`.ds-consent-journey__phase[data-phase="${phase}"]`)).toHaveCount(0);
  const line = page.locator(".ds-consent-journey__not-run");
  await expect(line).toContainText("no forman parte de esta versión del informe y no afectan a la nota.");
  await expect(line).not.toContainText("esta vez");
  await context.close();
});

test("nota V3 sin cifra: las partes calculadas constan como «No evaluada»", async ({ browser }) => {
  const { context, page } = await openReport(browser, reportWithScoreV3NotEvaluated());
  await expect(page.locator(".ds-dimension-summary__state").first()).toHaveText("No evaluada");
  await context.close();
});

test("guardar antes de preguntar y tras el rechazo se explica en la nota y en el método", async ({ browser }) => {
  const { context, page } = await openReport(browser, reportWithStorageBeforeAndAfterReject());
  // El informe solo acredita presencia tras el rechazo: la nota no afirma nueva instalación ni transmisión.
  await expect(page.locator(".ds-dimension-summary")).toContainText(REPORT_NOTES_COPY.twoStorageFactsPresence);
  await expect(block(page, "Cómo se hizo").getByText(REPORT_NOTES_COPY.twoStorageFactsPresence)).toBeAttached();
  expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
  await context.close();
});

for (const [site, code] of [
  ["sin aviso (caso casarurallola)", "consent_notice_not_located"],
  ["aviso sin opción de rechazo (caso grumphya)", "consent_reject_option_not_located"],
] as const) {
  test(`${site}: se dice lo que no se encontró, no que falló la prueba`, async ({ browser }) => {
    const { context, page } = await openReport(browser, reportWithoutRejectControl(code), "cookies");
    const rejected = page.locator('.ds-consent-journey__phase[data-phase="rejected"]');
    await expect(rejected).toContainText(getLimitationLabel(code));
    await expect(rejected).not.toContainText("No pudimos probar");
    await expect(rejected).not.toContainText("Pulsamos");
    await context.close();
  });
}
