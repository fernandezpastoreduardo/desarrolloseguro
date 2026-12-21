import { expect, test } from "@playwright/test";
import { publicAuditReportV2Fixture } from "../src/public-audit-v2/report/public-audit-report-test-fixture.js";

const API = "/api/desarrollo-seguro/v1/public-audit-v2";
const HOST = "example.org";
const REPORT = "123e4567-e89b-42d3-a456-426614174200";
const JOB = "11111111-1111-4111-8111-111111111111";

function apiRequests(page: import("@playwright/test").Page): string[] {
  const urls: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/api/")) urls.push(url.pathname);
  });
  return urls;
}

test("el informe pide sus datos una sola vez: la anticipada la consume la aplicación", async ({ page }) => {
  const requests = apiRequests(page);
  await page.route(`**${API}/reports/${REPORT}`, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(publicAuditReportV2Fixture("browser-state")) }));
  await page.goto(`/app/v2/?audit-report=${REPORT}&audit-host=${HOST}`);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(page.getByText("Cargando el informe público V2")).toHaveCount(0);
  expect(requests).toEqual([`${API}/reports/${REPORT}`]);
});

test("el progreso pide el trabajo una sola vez al abrirse", async ({ page }) => {
  const requests = apiRequests(page);
  await page.route(`**${API}/domains/${HOST}/jobs/${JOB}`, (route) => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify({
      jobId: JOB, hostname: HOST, state: "queued", queuedAt: "2026-12-15T10:00:00.000Z", startedAt: null,
      finishedAt: null, progress: null, errorCode: null, reportId: null,
    }),
  }));
  await page.goto(`/app/v2/?audit-job=${JOB}&audit-host=${HOST}`);
  await expect(page.getByRole("heading", { level: 1, name: HOST })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Esperando turno" })).toBeVisible();
  expect(requests).toEqual([`${API}/domains/${HOST}/jobs/${JOB}`]);
});

test("si la anticipada falla, la aplicación hace su petición normal y muestra el estado real", async ({ page }) => {
  const requests = apiRequests(page);
  let calls = 0;
  await page.route(`**${API}/reports/${REPORT}`, (route) => {
    calls += 1;
    if (calls === 1) return route.abort("failed");
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(publicAuditReportV2Fixture("browser-state")) });
  });
  await page.goto(`/app/v2/?audit-report=${REPORT}&audit-host=${HOST}`);
  await expect(page.getByText("Cargando el informe público V2")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  expect(requests).toEqual([`${API}/reports/${REPORT}`, `${API}/reports/${REPORT}`]);
});

test("sin dominio en la URL, el informe sigue pidiendo su ruta una sola vez", async ({ page }) => {
  const requests = apiRequests(page);
  await page.route(`**${API}/reports/${REPORT}`, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(publicAuditReportV2Fixture("browser-state")) }));
  // Sin dominio en la URL, la aplicación valida solo el identificador y pide la misma ruta una vez.
  await page.goto(`/app/v2/?audit-report=${REPORT}`);
  await expect(page.getByText("Cargando el informe público V2")).toHaveCount(0);
  expect(requests).toEqual([`${API}/reports/${REPORT}`]);
});
