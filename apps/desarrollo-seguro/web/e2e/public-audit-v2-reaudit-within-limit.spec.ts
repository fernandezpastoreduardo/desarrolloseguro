import { expect, test } from "@playwright/test";
import { publicAuditReportV2Fixture } from "../src/public-audit-v2/report/public-audit-report-test-fixture.js";

// Recorrido FLW2-T6: «vuelvo a auditar el mismo dominio a los 2 minutos». La API se simula con page.route: el segundo
// POST devuelve el mismo trabajo ya completo (límite de 10 minutos por dominio) y la web muestra ESE informe con el aviso,
// sin pantalla de progreso ni lista de historial. La regla del servidor se prueba con PostgreSQL (migración 101).
const JOB = "11111111-1111-4111-8111-111111111111";
const HOST = "example.org";
const REPORT = "123e4567-e89b-42d3-a456-426614174200";
const API = "**/api/desarrollo-seguro/v1/public-audit-v2";
const NOTICE = "Este resultado corresponde a un informe ya existente. No se inicia un análisis nuevo con esta consulta.";
const SHOT_DIR = process.env.DS_E2E_SHOT_DIR;

test("a second request within 10 minutes opens the existing report with a notice and no new analysis", async ({ page }) => {
  let posts = 0;
  await page.route(`${API}/domains/${HOST}/analysis-requests`, async (route) => {
    posts += 1;
    await route.fulfill({ status: 202, json: { hostname: HOST, targetUrl: `https://${HOST}/`, state: posts === 1 ? "queued" : "complete", jobId: JOB } });
  });
  await page.route(`${API}/domains/${HOST}/jobs/${JOB}`, async (route) => {
    await route.fulfill({ json: {
      jobId: JOB, hostname: HOST, state: "complete", queuedAt: "2026-12-15T10:00:00.000Z", startedAt: "2026-12-15T10:00:05.000Z",
      finishedAt: "2026-12-15T10:01:00.000Z", progress: null, errorCode: null, failureCategory: null, reportId: REPORT,
    } });
  });
  await page.route(`${API}/reports/${REPORT}`, async (route) => { await route.fulfill({ json: publicAuditReportV2Fixture("complete") }); });
  let historyCalls = 0;
  await page.route(`${API}/domains/${HOST}/history`, async (route) => { historyCalls += 1; await route.fulfill({ json: [] }); });

  const audit = async (): Promise<void> => {
    await page.goto("/app/v2/");
    await page.getByLabel("Dominio a analizar").fill(HOST);
    await page.getByRole("checkbox", { name: /^Confirmo que soy titular/u }).check();
    await page.getByRole("button", { name: "Auditar" }).click();
  };

  await audit();
  await expect(page).toHaveURL(`/app/v2/?audit-report=${REPORT}&audit-host=${HOST}`, { timeout: 15_000 });
  await expect(page.getByText(NOTICE)).toHaveCount(0);

  await audit();
  await expect(page).toHaveURL(`/app/v2/?audit-report=${REPORT}&audit-host=${HOST}&audit-reused=1`, { timeout: 15_000 });
  await expect(page.getByText(NOTICE)).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Esperando turno" })).toHaveCount(0);
  await expect(page.getByRole("list", { name: `Informes de ${HOST}` })).toHaveCount(0);
  expect(posts).toBe(2);
  expect(historyCalls).toBe(0);
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/reaudit-within-10-min.png`, fullPage: false });
});
