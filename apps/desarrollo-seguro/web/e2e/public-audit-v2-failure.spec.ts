import { expect, test, type Page } from "@playwright/test";
import { E2E_HOST } from "./support/e2e-origin.js";

// Vista de error interno (T7). La API se simula con page.route.
const JOB = "11111111-1111-4111-8111-111111111111";
const NEW_JOB = "33333333-3333-4333-8333-333333333333";
const HOST = "example.org";
const failureUrl = (job: string) => `/app/v2/?audit-job=${job}&audit-host=${HOST}`;
const API = "**/api/desarrollo-seguro/v1/public-audit-v2";

type Snapshot = Record<string, unknown>;
const snapshot = (patch: Snapshot): Snapshot => ({
  jobId: JOB, hostname: HOST, state: "queued", queuedAt: "2026-12-15T10:00:00.000Z", startedAt: null,
  finishedAt: null, progress: null, errorCode: null, reportId: null, ...patch,
});
const running = (stage: string): Snapshot =>
  snapshot({ state: "running", startedAt: "2026-12-15T10:00:05.000Z", progress: { stage, code: "started" } });
const failed = (stage: string | null, errorCode = "consent_incomplete"): Snapshot => snapshot({
  state: "failed", startedAt: "2026-12-15T10:00:05.000Z", finishedAt: "2026-12-15T10:01:00.000Z", errorCode,
  progress: stage === null ? null : { stage, code: "started" },
});

/** Sirve los estados en orden; el último se repite. Devuelve el contador de consultas. */
async function serveJob(page: Page, states: Snapshot[], job = JOB): Promise<{ calls: () => number }> {
  let calls = 0;
  await page.route(`${API}/domains/${HOST}/jobs/${job}`, async (route) => {
    const state = states[Math.min(calls, states.length - 1)];
    calls += 1;
    await route.fulfill({ json: { ...state, jobId: job } });
  });
  return { calls: () => calls };
}

/** Admite en orden cada respuesta (429 o trabajo nuevo) y guarda lo que se envió. */
async function serveAdmission(page: Page, statuses: (202 | 429)[]): Promise<{ bodies: unknown[] }> {
  const bodies: unknown[] = [];
  await page.route(`${API}/domains/${HOST}/analysis-requests`, async (route) => {
    const status = statuses[Math.min(bodies.length, statuses.length - 1)];
    expect(route.request().method()).toBe("POST");
    bodies.push(route.request().postDataJSON());
    await route.fulfill(status === 429
      ? { status, json: { message: "public_audit_v2_rate_limited" } }
      : { status, json: { hostname: HOST, targetUrl: `https://${HOST}/`, state: "queued", jobId: NEW_JOB } });
  });
  return { bodies };
}

const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth);
const step = (page: Page, stage: string) => page.locator(`.ds-failure-route li[data-stage='${stage}']`);
const title = (page: Page) => page.getByRole("heading", { level: 1, name: `No hemos podido terminar el análisis de ${HOST}` });

test("goes from running to failed live, keeps the live region and stops asking", async ({ page }) => {
  const hosts = new Set<string>();
  page.on("request", (request) => hosts.add(new URL(request.url()).host));
  const job = await serveJob(page, [running("consent"), failed("consent")]);
  await page.clock.install();
  await page.goto(failureUrl(JOB));
  await expect(page.locator("li[data-stage='consent']")).toHaveAttribute("aria-current", "step");
  await page.evaluate(() => { (window as Window & { live?: Element }).live = document.querySelector(".ds-progress__live")!; });

  await page.clock.runFor(5_000);
  await expect(title(page)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(step(page, "consent")).toContainText("Aquí se paró");
  await expect(step(page, "capture")).toContainText("Superado");
  await expect(step(page, "assembly")).toContainText("No llegó a hacerse");
  await expect(page.getByRole("heading", { level: 2, name: "Se paró en «Probar el aviso de cookies»" })).toBeVisible();
  expect(await page.evaluate(() => document.querySelector(".ds-progress__live") === (window as Window & { live?: Element }).live)).toBe(true);
  await expect(page.locator(".ds-progress__live")).toContainText("No hemos podido terminar el análisis");

  const calls = job.calls();
  await page.clock.runFor(120_000);
  expect(job.calls()).toBe(calls);
  const html = await page.evaluate(() => document.querySelector("main")!.innerHTML.replace(/ data-stage="[a-z_]+"/g, ""));
  expect(html).not.toContain("consent_incomplete");
  expect(html).not.toContain(JOB);
  expect([...hosts]).toEqual([E2E_HOST]);
});

test("retries with a single request for the same domain and opens the new job", async ({ page }) => {
  await serveJob(page, [failed("navigation", "capture_failed")]);
  await serveJob(page, [snapshot({})], NEW_JOB);
  const admission = await serveAdmission(page, [202]);
  await page.goto(failureUrl(JOB));
  await page.getByRole("button", { name: "Reintentar" }).dblclick();
  await expect(page).toHaveURL(failureUrl(NEW_JOB));
  await expect(page.getByRole("heading", { level: 2, name: "Esperando turno" })).toBeVisible();
  expect(admission.bodies).toEqual([{ authorized: true, targetUrl: `https://${HOST}/` }]);
});

test("explains a rejected retry and allows trying again", async ({ page }) => {
  await serveJob(page, [failed("assembly", "persistence_failed")]);
  await serveJob(page, [snapshot({})], NEW_JOB);
  const admission = await serveAdmission(page, [429, 202]);
  await page.goto(failureUrl(JOB));
  const retry = page.getByRole("button", { name: "Reintentar" });
  await retry.click();
  await expect(page.getByRole("alert")).toHaveText("Has hecho demasiadas solicitudes. Espera un momento.");
  await expect(page).toHaveURL(failureUrl(JOB));
  await expect(retry).toBeFocused();
  await retry.click();
  await expect(page).toHaveURL(failureUrl(NEW_JOB));
  expect(admission.bodies).toHaveLength(2);
});

test("works from the keyboard: retry, back and history in that order", async ({ page }) => {
  await serveJob(page, [failed("consent")]);
  await page.goto(failureUrl(JOB));
  const retry = page.getByRole("button", { name: "Reintentar" });
  const back = page.getByRole("link", { name: "Volver" });
  await retry.focus();
  await expect(retry).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(back).toBeFocused();
  expect(await back.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe("solid");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Consultar historial" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/app/v2/");
  await expect(page.getByRole("heading", { level: 1, name: "Mira qué hace una web con tus datos" })).toBeVisible();
});

test("retries with Enter", async ({ page }) => {
  await serveJob(page, [failed("consent")]);
  await serveJob(page, [snapshot({})], NEW_JOB);
  await serveAdmission(page, [202]);
  await page.goto(failureUrl(JOB));
  await page.getByRole("button", { name: "Reintentar" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(failureUrl(NEW_JOB));
});

for (const colorScheme of ["light", "dark"] as const) {
  for (const width of [390, 1280]) {
    test(`fits ${width} px without overflow and keeps 44 px targets (${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width, height: 844 });
      await serveJob(page, [failed("consent")]);
      await page.goto(failureUrl(JOB));
      await expect(title(page)).toBeVisible();
      expect(await noOverflow(page)).toBe(true);
      for (const control of [
        page.getByRole("button", { name: "Reintentar" }),
        page.getByRole("link", { name: "Volver" }),
        page.getByRole("link", { name: "Consultar historial" }),
      ]) {
        expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      // Horizontal en escritorio y vertical en móvil.
      const first = (await step(page, "target_resolution").boundingBox())!;
      const second = (await step(page, "navigation").boundingBox())!;
      if (width === 390) expect(second.y).toBeGreaterThan(first.y);
      else expect(second.x).toBeGreaterThan(first.x);
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
    });
  }
}
