import { expect, test, type Browser } from "@playwright/test";
import { getLimitationLabel } from "../src/public-audit-v2/report/public-audit-report-copy.js";
import {
  reportForConsentMotive,
  reportWithRejectAmbiguityLimitation,
} from "../src/public-audit-v2/report/blocks/consent-journey-stage-fixtures.js";
import { E2E_HOST } from "./support/e2e-origin.js";

// CUB2B: limitación de ambigüedad del rechazo (texto B6). El productor la emite solo con la bandera
// DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED encendida; aquí la API se simula con page.route, así que la bandera
// encendida se representa con el informe que emite el productor en ese caso, y la apagada con el informe sin la limitación.
const HOST = "example.org";
// Mismo id que el informe de fixture (la página compara el id pedido con el del informe recibido).
const REPORT = "123e4567-e89b-42d3-a456-426614174200";
const API = "**/api/desarrollo-seguro/v1/public-audit-v2";
const B6 = getLimitationLabel("consent_reject_control_ambiguous");

async function openReport(browser: Browser, report: ReturnType<typeof reportForConsentMotive>) {
  const context = await browser.newContext({ colorScheme: "light", viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const hosts = new Set<string>();
  page.on("request", (request) => hosts.add(new URL(request.url()).host));
  await page.route(`${API}/reports/${REPORT}`, (route) => route.fulfill({ json: report }));
  await page.goto(`/app/v2/?audit-report=${REPORT}&audit-host=${HOST}`);
  await expect(page.getByRole("heading", { level: 1, name: HOST })).toBeVisible();
  return { context, page, hosts };
}

test("con la bandera apagada el informe no muestra el texto B6", async ({ browser }) => {
  const { context, page, hosts } = await openReport(browser, reportForConsentMotive("loads_discordant"));
  await expect(page.locator(".ds-coverage__limitations li", { hasText: B6 })).toHaveCount(0);
  expect([...hosts]).toEqual([E2E_HOST]);
  await context.close();
});

test("con la bandera encendida y dos candidatos en el mismo gestor, el informe muestra el texto B6", async ({ browser }) => {
  const { context, page, hosts } = await openReport(browser, reportWithRejectAmbiguityLimitation());
  await expect(page.locator(".ds-coverage__limitations li", { hasText: B6 })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
  expect([...hosts]).toEqual([E2E_HOST]);
  await context.close();
});
