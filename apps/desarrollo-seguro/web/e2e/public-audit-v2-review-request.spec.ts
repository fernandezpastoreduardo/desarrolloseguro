import { expect, test, type Page } from "@playwright/test";
import { APPROVED_REVIEW_REQUEST_COPY } from "../src/public-audit-v2/copy/review-request-copy.js";
import { publicAuditReportV2Fixture } from "../src/public-audit-v2/report/public-audit-report-test-fixture.js";

// Formulario de revisión. La API se simula con page.route; el montaje aislado usa textos de relleno.
const HARNESS = "/app/e2e/harness/review-request.html";
const ROUTE = "**/api/desarrollo-seguro/v1/public-audit-v2/review-requests";
const REPORT = "123e4567-e89b-42d3-a456-426614174200";
const VIEWPORTS = [{ name: "movil", width: 390, height: 844 }, { name: "escritorio", width: 1440, height: 900 }] as const;
const LONG_HOST = `${"subdominio-muy-largo".repeat(3)}.${"otro-tramo-largo".repeat(3)}.example.org`;

const backend = (page: Page, enabled: boolean) =>
  page.route(`${ROUTE}/availability`, (route) => (enabled ? route.fulfill({ json: { enabled: true } }) : route.fulfill({ status: 404, json: {} })));
const overflows = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth !== window.innerWidth);
async function fill(page: Page) {
  await page.getByLabel("Tipo de solicitud").selectOption("factual_error");
  await page.getByLabel("Motivo de la solicitud").fill("Dato incorrecto.");
  await page.getByLabel("Correo de contacto").fill("persona@example.com");
}

for (const { name, width, height } of VIEWPORTS) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`formulario y acuse sin desbordamiento (${name}, ${colorScheme})`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme, viewport: { width, height } });
      const page = await context.newPage();
      const sent: unknown[] = [];
      await backend(page, true);
      await page.route(ROUTE, (route) => {
        sent.push(route.request().postDataJSON());
        return route.fulfill({ status: 202, json: { requestId: REPORT, status: "received" } });
      });
      await page.goto(`${HARNESS}?host=${LONG_HOST}`);
      await expect(page.getByText(APPROVED_REVIEW_REQUEST_COPY.notice)).toBeVisible();
      await expect(page.getByRole("checkbox")).toHaveCount(0);
      expect(await overflows(page)).toBe(false);
      const shots = process.env.DS_E2E_SHOTS_DIR;
      if (shots) await page.screenshot({ path: `${shots}/formulario-${name}-${colorScheme}.png`, fullPage: true });

      await fill(page);
      await page.getByLabel("Motivo de la solicitud").fill("a".repeat(2001));
      await page.getByRole("button", { name: "Texto de prueba: enviar" }).click();
      await expect(page.getByText("2001 / 2000")).toBeVisible();
      await expect(page.getByLabel("Motivo de la solicitud")).toBeFocused();
      expect(sent).toHaveLength(0);
      expect(await overflows(page)).toBe(false);

      // Envío solo con teclado: del motivo al botón con Tab y activación con Intro.
      await page.getByLabel("Motivo de la solicitud").fill("Dato incorrecto.");
      for (let step = 0; step < 3; step += 1) await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Texto de prueba: enviar" })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status")).toHaveText(APPROVED_REVIEW_REQUEST_COPY.acknowledgement);
      await expect(page.getByRole("status")).toBeFocused();
      expect(sent).toEqual([{ hostname: LONG_HOST, reportReference: REPORT, requestType: "factual_error", reason: "Dato incorrecto.", contactEmail: "persona@example.com" }]);
      expect(await overflows(page)).toBe(false);
      if (shots) await page.screenshot({ path: `${shots}/acuse-${name}-${colorScheme}.png`, fullPage: true });
      await context.close();
    });
  }
}

test("un envío rechazado se anuncia y conserva lo escrito", async ({ page }) => {
  await backend(page, true);
  await page.route(ROUTE, (route) => route.fulfill({ status: 429, json: {} }));
  await page.goto(HARNESS);
  await fill(page);
  await page.getByRole("button", { name: "Texto de prueba: enviar" }).click();
  await expect(page.getByRole("alert")).toHaveText("Texto de prueba: no enviado");
  await expect(page.getByLabel("Motivo de la solicitud")).toHaveValue("Dato incorrecto.");
});

test("con el backend apagado no se muestra nada", async ({ page }) => {
  await backend(page, false);
  const answered = page.waitForResponse(`${ROUTE}/availability`);
  await page.goto(HARNESS);
  await answered;
  await expect(page.locator(".ds-review-request")).toHaveCount(0);
  await expect(page.locator("form")).toHaveCount(0);
});

test("el informe real no muestra ni consulta el formulario mientras falten textos aprobados", async ({ page }) => {
  const requested: string[] = [];
  page.on("request", (request) => requested.push(request.url()));
  await backend(page, true);
  await page.route(`**/api/desarrollo-seguro/v1/public-audit-v2/reports/${REPORT}`, (route) => route.fulfill({ json: publicAuditReportV2Fixture("complete") }));
  await page.goto(`/app/v2/?audit-report=${REPORT}&audit-host=example.org`);
  await expect(page.getByRole("heading", { level: 1, name: "example.org" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.locator(".ds-review-request")).toHaveCount(0);
  expect(requested.filter((url) => url.includes("review-requests"))).toEqual([]);
});
