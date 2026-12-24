import { expect, test } from "@playwright/test";
import { publicAuditReportV2Fixture } from "../src/public-audit-v2/report/public-audit-report-test-fixture.js";
import { E2E_HOST } from "./support/e2e-origin.js";

// Recorrido integrado (norma 21): solicitar -> progreso -> apertura automática del informe -> historial -> informe.
// La API se simula con page.route; solo se admiten peticiones a 127.0.0.1 en el puerto de DS_E2E_PORT (4173 por defecto).
const JOB = "11111111-1111-4111-8111-111111111111";
const HOST = "example.org";
const REPORT = "123e4567-e89b-42d3-a456-426614174200";
const OLDER_REPORT = "123e4567-e89b-42d3-a456-426614174201";
const API = "**/api/desarrollo-seguro/v1/public-audit-v2";

const snapshot = (patch: Record<string, unknown>): Record<string, unknown> => ({
  jobId: JOB, hostname: HOST, state: "queued", queuedAt: "2026-12-15T10:00:00.000Z", startedAt: null,
  finishedAt: null, progress: null, errorCode: null, failureCategory: null, reportId: null, ...patch,
});
const STARTED = "2026-12-15T10:00:05.000Z";
const FINISHED = "2026-12-15T10:01:00.000Z";

const MODES = [
  { colorScheme: "light", reducedMotion: "no-preference" },
  { colorScheme: "dark", reducedMotion: "no-preference" },
  { colorScheme: "light", reducedMotion: "reduce" },
  { colorScheme: "dark", reducedMotion: "reduce" },
] as const;

for (const { colorScheme, reducedMotion } of MODES) {
  test(`walks request, progress, automatic report, history and report (${colorScheme}, motion ${reducedMotion})`, async ({ browser }) => {
    const context = await browser.newContext({ colorScheme, reducedMotion });
    const page = await context.newPage();
    const hosts = new Set<string>();
    page.on("request", (request) => hosts.add(new URL(request.url()).host));

    const states = [
      snapshot({}),
      snapshot({ state: "running", startedAt: STARTED, progress: { stage: "capture", code: "started" } }),
      snapshot({ state: "incomplete", startedAt: STARTED, finishedAt: FINISHED, reportId: REPORT }),
    ];
    let jobCalls = 0;
    await page.route(`${API}/domains/${HOST}/analysis-requests`, async (route) => {
      expect(route.request().postDataJSON()).toEqual({ authorized: true, targetUrl: `https://${HOST}/` });
      await route.fulfill({ status: 202, json: { hostname: HOST, targetUrl: `https://${HOST}/`, state: "queued", jobId: JOB } });
    });
    await page.route(`${API}/domains/${HOST}/jobs/${JOB}`, async (route) => {
      const state = states[Math.min(jobCalls, states.length - 1)];
      jobCalls += 1;
      await route.fulfill({ json: state });
    });
    await page.route(`${API}/reports/${REPORT}`, async (route) => {
      await route.fulfill({ json: publicAuditReportV2Fixture("incomplete") });
    });
    await page.route(`${API}/domains/${HOST}/history`, async (route) => {
      await route.fulfill({
        json: [
          { reportId: REPORT, hostname: HOST, status: "incomplete", completedAt: "2026-12-15T10:01:00.000Z", score: null, methodology: "previous", provisionalHttpNote: false },
          { reportId: OLDER_REPORT, hostname: HOST, status: "complete", completedAt: "2026-12-02T17:10:00.000Z", score: 61, methodology: "previous", provisionalHttpNote: false },
        ],
      });
    });
    await page.route(`${API}/reports/${OLDER_REPORT}`, async (route) => {
      await route.fulfill({ json: { ...publicAuditReportV2Fixture("complete"), reportId: OLDER_REPORT } });
    });

    await page.clock.install();
    await page.goto("/app/v2/");
    await expect(page.getByRole("heading", { level: 1, name: "Mira qué hace una web con tus datos" })).toBeVisible();
    await page.getByLabel("Dominio a analizar").fill(HOST);
    await page.getByRole("checkbox", { name: /^Confirmo que soy titular/u }).check();
    await page.getByRole("button", { name: "Auditar" }).click();

    await expect(page).toHaveURL(`/app/v2/?audit-job=${JOB}&audit-host=${HOST}`);
    await expect(page.getByRole("heading", { level: 1, name: HOST })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Esperando turno" })).toBeVisible();
    const track = page.getByRole("list", { name: "Pasos del análisis" });
    await page.clock.runFor(5_000);
    await expect(track.locator("li[data-stage='capture']")).toHaveAttribute("aria-current", "step");

    await page.evaluate(() => {
      const region = document.querySelector<HTMLElement>(".ds-audit-v2__announcement");
      if (region === null || region.textContent !== "") throw new Error("La región de aviso debe montarse vacía.");
      region.setAttribute("data-journey-region", "1");
    });
    await page.clock.runFor(5_000);
    await expect(page.getByRole("heading", { level: 2, name: "Informe listo" })).toBeVisible();
    await page.clock.runFor(1_500);
    await expect(page).toHaveURL(`/app/v2/?audit-report=${REPORT}&audit-host=${HOST}`);
    await expect(page.getByRole("heading", { level: 1, name: HOST })).toBeFocused();
    const notice = page.locator(".ds-audit-v2__announcement[data-journey-region]");
    await expect(notice).toHaveText(`El análisis ha terminado. Se muestra el informe de ${HOST}.`);
    await expect(notice).toHaveAttribute("aria-live", "polite");
    expect(await page.locator("a[href^='#']").count()).toBe(0);
    // UI-22: el veredicto trae «Notas por partes» con seis dimensiones («Previsto» en Seguridad y Transparencia, «Próximamente» en el resto), también sin nota global.
    await expect(page.getByRole("heading", { level: 3, name: "Notas por partes" })).toBeVisible();
    await expect(page.locator(".ds-dimension-summary__item")).toHaveCount(6);
    await expect(page.locator(".ds-dimension-summary__state")).toHaveText(["Próximamente", "Próximamente", "Próximamente", "Próximamente", "Previsto", "Previsto"]);

    await page.getByRole("link", { name: `Volver al historial de ${HOST}` }).click();
    await expect(page).toHaveURL(`/app/v2/?audit-host=${HOST}`);
    await expect(page.getByRole("heading", { level: 1, name: "Consulta el historial de una web" })).toBeVisible();
    const list = page.getByRole("list", { name: `Informes de ${HOST}` });
    await expect(list.getByRole("listitem")).toHaveCount(2);
    await expect(list).toContainText("Evaluación global: 61 de 100");

    await list.getByRole("link").nth(1).click();
    await expect(page).toHaveURL(`/app/v2/?audit-report=${OLDER_REPORT}&audit-host=${HOST}`);
    await expect(page.getByRole("heading", { level: 1, name: HOST })).toBeVisible();
    // Una apertura manual no mueve el foco ni anuncia nada.
    await expect(page.getByRole("heading", { level: 1, name: HOST })).not.toBeFocused();
    await expect(page.locator(".ds-audit-v2__announcement")).toHaveText("");

    expect(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length })))
      .toEqual({ local: 0, session: 0 });
    expect([...hosts]).toEqual([E2E_HOST]);
    await context.close();
  });
}
