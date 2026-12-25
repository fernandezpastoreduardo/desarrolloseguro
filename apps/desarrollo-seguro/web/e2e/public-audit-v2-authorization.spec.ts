import { expect, test } from "@playwright/test";

// Dictamen 37, punto 5: ni la entrada ni «Reintentar» piden un análisis sin la casilla marcada. API simulada.
const HOST = "example.org";
const JOB = "11111111-1111-4111-8111-111111111111";
const AUTHORIZATION = "Confirmo que soy titular del sitio o que tengo autorización para solicitar este análisis y acepto que DesarrolloSeguro realice una observación automatizada del dominio indicado.";
const MISSING = "Debes confirmar que eres titular del sitio o que tienes autorización para solicitar este análisis. El análisis no se iniciará hasta que confirmes esta autorización.";
const API = "**/api/desarrollo-seguro/v1/public-audit-v2";

test("no se pide el análisis sin la casilla, ni al entrar ni al reintentar (teclado)", async ({ page }) => {
  const requests: unknown[] = [];
  await page.route(`${API}/domains/${HOST}/analysis-requests`, async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({ status: 202, json: { hostname: HOST, targetUrl: `https://${HOST}/`, state: "queued", jobId: JOB } });
  });
  await page.route(`${API}/domains/${HOST}/jobs/${JOB}`, async (route) => {
    await route.fulfill({ json: {
      jobId: JOB, hostname: HOST, state: "failed", queuedAt: "2026-12-15T10:00:00.000Z", startedAt: "2026-12-15T10:00:05.000Z",
      finishedAt: "2026-12-15T10:01:00.000Z", progress: null, errorCode: "capture_failed", failureCategory: null, reportId: null,
    } });
  });

  await page.goto("/app/v2/");
  const field = page.getByLabel("Dominio a analizar");
  await field.fill(HOST);
  await field.press("Enter");
  const box = page.getByRole("checkbox", { name: AUTHORIZATION });
  await expect(box).toBeFocused();
  await expect(box).toHaveAccessibleDescription(MISSING);
  await expect(page.getByRole("alert")).toHaveText(MISSING);
  expect(requests).toEqual([]);
  await page.keyboard.press("Space");
  await expect(box).toBeChecked();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Auditar" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`/app/v2/?audit-job=${JOB}&audit-host=${HOST}`);
  expect(requests).toEqual([{ authorized: true, targetUrl: `https://${HOST}/` }]);

  const retry = page.getByRole("button", { name: "Reintentar" });
  await retry.click();
  await expect(box).toBeFocused();
  await expect(box).toHaveAccessibleDescription(MISSING);
  expect(requests).toHaveLength(1);
  await box.check();
  await retry.click();
  await expect.poll(() => requests.length).toBe(2);
});
