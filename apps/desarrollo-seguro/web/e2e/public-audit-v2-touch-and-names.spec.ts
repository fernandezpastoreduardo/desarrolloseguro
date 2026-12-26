import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";

// Accesibilidad de /app/v2/ (public-audit-v2-report-ui.md): los controles sueltos miden al menos 44 px en el móvil,
// el nombre accesible contiene el texto visible y el teclado no pierde el foco. La API se simula con page.route.
const JOB = "11111111-1111-4111-8111-111111111111";
const HOST = "example.org";
const API = "**/api/desarrollo-seguro/v1/public-audit-v2";
const REPORT = JSON.parse(readFileSync(new URL("./fixtures/real-reports/complete-provisional-violation.json", import.meta.url), "utf8")) as { reportId: string; hostname: string };
const FAILED = {
  jobId: JOB, hostname: HOST, state: "failed", queuedAt: "2026-12-15T10:00:00.000Z", startedAt: "2026-12-15T10:00:05.000Z",
  finishedAt: "2026-12-15T10:01:00.000Z", progress: null, errorCode: "capture_failed", failureCategory: "internal_failure", reportId: null,
};

async function expectTouchSize(targets: Locator): Promise<void> {
  await expect(targets.first()).toBeVisible();
  for (const target of await targets.all()) {
    const box = (await target.boundingBox())!;
    expect(Math.round(box.height), await target.innerText()).toBeGreaterThanOrEqual(44);
    expect(Math.round(box.width), await target.innerText()).toBeGreaterThanOrEqual(44);
  }
}

const expectNoHorizontalScroll = async (page: Page): Promise<void> => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
};

async function openReport(page: Page): Promise<void> {
  await page.route(`${API}/reports/*`, (route) => route.fulfill({ json: REPORT }));
  await page.goto(`/app/v2/?audit-report=${REPORT.reportId}&audit-host=${REPORT.hostname}`);
  await expect(page.locator(".ds-audit-report__columns:not([aria-busy])")).toBeVisible();
}

test.describe("móvil 375", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("pie: enlaces tocables", async ({ page }) => {
    await page.goto("/app/v2/");
    await expectTouchSize(page.locator(".ds-public-shell-footer a"));
    await expectNoHorizontalScroll(page);
  });

  test("análisis fallido: «Solicitar de nuevo» tocable", async ({ page }) => {
    await page.route(`${API}/domains/${HOST}/jobs/${JOB}`, (route) => route.fulfill({ json: FAILED }));
    await page.goto(`/app/v2/?audit-job=${JOB}&audit-host=${HOST}`);
    await expectTouchSize(page.getByRole("link", { name: "Solicitar de nuevo" }));
  });

  test("enlace de progreso no válido: «Solicitar análisis» tocable", async ({ page }) => {
    await page.goto(`/app/v2/?audit-job=no-valido&audit-host=${HOST}`);
    await expectTouchSize(page.getByRole("main").getByRole("link", { name: "Solicitar análisis" }));
  });

  test("informe no encontrado: «Solicitar análisis» tocable", async ({ page }) => {
    await page.route(`${API}/reports/*`, (route) => route.fulfill({ status: 404, json: {} }));
    await page.goto(`/app/v2/?audit-report=123e4567-e89b-42d3-a456-426614174200&audit-host=${HOST}`);
    await expectTouchSize(page.getByRole("main").getByRole("link", { name: "Solicitar análisis" }));
  });

  test("informe: fuentes de los umbrales de rendimiento tocables", async ({ page }) => {
    await page.goto("/app/e2e/harness/performance-block.html");
    await expectTouchSize(page.locator(".ds-performance__rating-note a"));
    await expectNoHorizontalScroll(page);
  });

  test("informe: desplegable de la frase del sitio tocable", async ({ page }) => {
    await page.goto("/app/e2e/harness/transparency-block.html");
    await expectTouchSize(page.locator(".ds-transparency summary"));
  });
});

test("informe: el nombre del enlace a la fuente empieza por su texto visible", async ({ page }) => {
  await openReport(page);
  const links = page.locator(".ds-sources__item a");
  await expect(links.first()).toBeAttached();
  const names = await links.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label") ?? node.textContent ?? ""));
  for (const name of names) expect(name).toMatch(/^Abrir fuente: .+, enlace externo$/u);
});

test("entrada: si la solicitud falla, el teclado vuelve al campo del dominio", async ({ page }) => {
  await page.route(`${API}/domains/${HOST}/analysis-requests`, (route) => route.fulfill({ status: 500, json: {} }));
  await page.goto("/app/v2/");
  await page.getByLabel("Dominio a analizar").fill(HOST);
  await page.getByRole("button", { name: "Auditar" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  await expect(page.getByLabel("Dominio a analizar")).toBeFocused();
});

test("menú móvil: con teclado se abre, se cierra con Escape y devuelve el foco", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/app/v2/");
  const toggle = page.getByRole("button", { name: "Abrir menú" });
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Cerrar menú" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(toggle).toBeFocused();
});
