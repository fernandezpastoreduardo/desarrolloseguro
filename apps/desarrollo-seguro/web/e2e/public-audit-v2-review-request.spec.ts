import { expect, test, type Page } from "@playwright/test";
import { REVIEW_REQUEST_COPY as COPY } from "../src/public-audit-v2/copy/review-request-copy.js";
import { publicAuditReportV2Fixture } from "../src/public-audit-v2/report/public-audit-report-test-fixture.js";

// Formulario de revisión. La API se simula con page.route.
const HARNESS = "/app/e2e/harness/review-request.html";
const ROUTE = "**/api/desarrollo-seguro/v1/public-audit-v2/review-requests";
const REPORT = "123e4567-e89b-42d3-a456-426614174200";
const VIEWPORTS = [
  { name: "320", width: 320, height: 640 },
  { name: "360", width: 360, height: 740 },
  { name: "390", width: 390, height: 844 },
  { name: "768", width: 768, height: 1024 },
  { name: "1440", width: 1440, height: 900 },
] as const;
const LONG_HOST = `${"subdominio-muy-largo".repeat(3)}.${"otro-tramo-largo".repeat(3)}.example.org`;

const backend = (page: Page, enabled: boolean) =>
  page.route(`${ROUTE}/availability`, (route) => route.fulfill({ json: { enabled } }));
const overflows = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth !== window.innerWidth);
async function fill(page: Page) {
  await page.getByRole("radio", { name: COPY.factualErrorOption }).check();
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
      await expect(page.getByText(COPY.notice)).toBeVisible();
      await expect(page.getByRole("checkbox")).toHaveCount(0);
      expect(await overflows(page)).toBe(false);
      const shots = process.env.DS_E2E_SHOTS_DIR;
      if (shots) await page.screenshot({ path: `${shots}/formulario-${name}-${colorScheme}.png`, fullPage: true });

      await fill(page);
      await page.getByLabel("Motivo de la solicitud").fill("a".repeat(2001));
      await page.getByRole("button", { name: COPY.submit }).click();
      await expect(page.getByText("2001 / 2000")).toBeVisible();
      await expect(page.getByLabel("Motivo de la solicitud")).toBeFocused();
      expect(sent).toHaveLength(0);
      expect(await overflows(page)).toBe(false);

      // Envío solo con teclado: del motivo al botón con Tab y activación con Intro.
      await page.getByLabel("Motivo de la solicitud").fill("Dato incorrecto.");
      for (let step = 0; step < 3; step += 1) await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: COPY.submit })).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("status")).toHaveText(COPY.acknowledgement);
      await expect(page.getByRole("status")).toBeFocused();
      expect(sent).toEqual([{ hostname: LONG_HOST, reportReference: REPORT, requestType: "factual_error", reason: "Dato incorrecto.", contactEmail: "persona@example.com" }]);
      expect(await overflows(page)).toBe(false);
      if (shots) await page.screenshot({ path: `${shots}/acuse-${name}-${colorScheme}.png`, fullPage: true });
      await context.close();
    });
  }
}

test("un envío limitado por el servidor se anuncia con su literal y conserva lo escrito", async ({ page }) => {
  await backend(page, true);
  await page.route(ROUTE, (route) => route.fulfill({ status: 429, json: {} }));
  await page.goto(HARNESS);
  await fill(page);
  await page.getByRole("button", { name: COPY.submit }).click();
  await expect(page.getByRole("alert")).toHaveText(COPY.sendLimited);
  await expect(page.getByLabel("Motivo de la solicitud")).toHaveValue("Dato incorrecto.");
});

test("un rechazo de datos del servidor y un fallo de red tienen cada uno su literal", async ({ page }) => {
  await backend(page, true);
  await page.route(ROUTE, (route) => route.fulfill({ status: 400, json: {} }));
  await page.goto(HARNESS);
  await fill(page);
  await page.getByRole("button", { name: COPY.submit }).click();
  await expect(page.getByRole("alert")).toHaveText(COPY.serverRejected);
  await page.unroute(ROUTE);
  await page.route(ROUTE, (route) => route.abort());
  await page.getByRole("button", { name: COPY.submit }).click();
  await expect(page.getByRole("alert")).toHaveText(COPY.sendFailed);
});

test("el tipo de solicitud es un grupo de opciones etiquetado, con foco visible por teclado", async ({ page }) => {
  await backend(page, true);
  await page.goto(HARNESS);
  const group = page.getByRole("group", { name: "Tipo de solicitud" });
  await expect(group).toBeVisible();
  await expect(group.getByRole("radio")).toHaveCount(2);
  await page.getByRole("radio", { name: COPY.factualErrorOption }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("radio", { name: COPY.otherReviewOption })).toBeChecked();
  await expect(page.getByRole("radio", { name: COPY.otherReviewOption })).toBeFocused();
  const outline = await page.getByRole("radio", { name: COPY.otherReviewOption }).evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
});

test("con el backend apagado no se muestra nada", async ({ page }) => {
  await backend(page, false);
  const answered = page.waitForResponse(`${ROUTE}/availability`);
  await page.goto(HARNESS);
  await answered;
  await expect(page.locator(".ds-review-request")).toHaveCount(0);
  await expect(page.locator("form")).toHaveCount(0);
});

const openRealReport = async (page: Page, enabled: boolean) => {
  const requested: string[] = [];
  page.on("request", (request) => requested.push(`${request.method()} ${new URL(request.url()).pathname}`));
  await backend(page, enabled);
  await page.route(`**/api/desarrollo-seguro/v1/public-audit-v2/reports/${REPORT}`, (route) => route.fulfill({ json: publicAuditReportV2Fixture("complete") }));
  await page.goto(`/app/v2/?audit-report=${REPORT}&audit-host=example.org`);
  await expect(page.getByRole("heading", { level: 1, name: "example.org" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  return requested;
};

test("con la bandera apagada el informe real no pinta nada y solo pregunta si está encendido", async ({ page }) => {
  const requested = await openRealReport(page, false);
  await expect(page.locator(".ds-review-request")).toHaveCount(0);
  await expect(page.locator("form")).toHaveCount(0);
  for (const value of [COPY.heading, COPY.submit, COPY.factualErrorOption, COPY.otherReviewOption, COPY.sendFailed]) await expect(page.getByText(value)).toHaveCount(0);
  // Vite sirve React en desarrollo con StrictMode, que repite el efecto: aquí pueden verse dos consultas iguales.
  // Que el componente consulta una sola vez lo fija la prueba unitaria.
  const asked = requested.filter((entry) => entry.includes("review-requests"));
  expect([...new Set(asked)]).toEqual(["GET /api/desarrollo-seguro/v1/public-audit-v2/review-requests/availability"]);
  expect(asked.length).toBeLessThanOrEqual(2);
  // Ni el paquete del formulario (con sus textos) se descarga.
  expect(requested.filter((entry) => /review-request-(form|copy|text-area)/u.test(entry))).toEqual([]);
});

test("con la bandera encendida el informe real muestra el formulario al final", async ({ browser }) => {
  for (const { name, width, height } of VIEWPORTS) {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    await openRealReport(page, true);
    const section = page.getByRole("region", { name: COPY.heading });
    await expect(section).toBeVisible();
    // La sección del formulario no desborda. El menú de cabecera de la carcasa V2 sí sobresale a 320px: fuera de este cambio.
    const fits = await section.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.left >= 0 && r.right <= window.innerWidth + 0.5 && el.scrollWidth <= el.clientWidth + 1;
    });
    expect(fits, `la sección del formulario cabe a ${width}px`).toBe(true);
    const shots = process.env.DS_E2E_SHOTS_DIR;
    if (shots) await section.screenshot({ path: `${shots}/informe-${name}.png` });
    await context.close();
  }
});
