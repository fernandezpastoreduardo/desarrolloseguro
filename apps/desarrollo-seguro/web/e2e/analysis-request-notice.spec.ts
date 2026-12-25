import { expect, test, type Page } from "@playwright/test";
import { E2E_ORIGIN } from "./support/e2e-origin.js";
import { serveStaticHome } from "./support/static-home.js";

// Sin casilla: un solo gesto pide el análisis; junto al botón van la frase y las condiciones de uso. API simulada.
// DS_E2E_SHOTS_DIR (opcional) guarda capturas fuera del repositorio.
const HOST = "example.org";
const JOB = "11111111-1111-4111-8111-111111111111";
const API = "**/api/desarrollo-seguro/v1/public-audit-v2";
const TERMS = "/desarrollo-seguro/condiciones-de-uso.html";
const phrase = (action: string) =>
  `Al pulsar «${action}», visitaremos la web como lo haría cualquier persona y prepararemos un informe.`;

test.beforeEach(async ({ page }) => {
  await page.context().addCookies([{ name: "ds-first-entry-notice-dismissed", value: "1", url: `${E2E_ORIGIN}/`, sameSite: "Lax" }]);
});

async function mockV2(page: Page): Promise<unknown[]> {
  const requests: unknown[] = [];
  await page.route(`${API}/domains/${HOST}/analysis-requests`, async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({ status: 202, json: { hostname: HOST, targetUrl: `https://${HOST}/`, state: "queued", jobId: JOB } });
  });
  await page.route(`${API}/domains/${HOST}/jobs/${JOB}`, (route) => route.fulfill({ json: {
    jobId: JOB, hostname: HOST, state: "failed", queuedAt: "2026-12-15T10:00:00.000Z", startedAt: "2026-12-15T10:00:05.000Z",
    finishedAt: "2026-12-15T10:01:00.000Z", progress: null, errorCode: "capture_failed", failureCategory: null, reportId: null,
  } }));
  return requests;
}

async function mockPortal(page: Page, requests: unknown[], result: object): Promise<void> {
  await page.route(`**/domains/${HOST}/status*`, (route) => route.fulfill({ json: {
    hostname: HOST, enrollment: "on_demand", state: "not_scanned", failureCode: null, activeJobId: null,
    lastReport: null, checkedAt: "2026-11-11T00:00:00.000Z",
  } }));
  await page.route("**/analysis-requests", async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({ status: 202, json: { hostname: HOST, targetUrl: `https://${HOST}/`, ...result } });
  });
}

async function searchPortal(page: Page): Promise<void> {
  await page.goto("/app/");
  await page.getByRole("textbox", { name: "URL HTTPS que quieres auditar" }).fill(`https://${HOST}/`);
  await page.getByRole("button", { name: "Consultar informe" }).click();
  await expect(page.getByRole("button", { name: "Solicitar análisis" })).toBeVisible();
}

// Sin animaciones de aparición y desde arriba: si no, la captura completa sale con huecos y la cabecera desplazada.
async function shoot(page: Page, path: string): Promise<void> {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path, animations: "disabled", fullPage: true });
}

async function expectFitsAndShoot(page: Page, name: string): Promise<void> {
  // A 320 la cabecera común ya desborda (botón de menú, previo): solo se mide el aviso y su botón.
  const width = page.viewportSize()!.width;
  for (const element of [page.locator(".ds-analysis-notice"), page.getByRole("link", { name: "Condiciones de uso" })]) {
    const box = await element.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
  }
  if (width > 320) expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const shotsDir = process.env.DS_E2E_SHOTS_DIR;
  if (shotsDir) await shoot(page, `${shotsDir}/${name}-${width}.png`);
}

for (const width of [320, 390, 1440]) {
  test(`/app/v2/ pide el análisis directamente, al entrar y al reintentar (${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const requests = await mockV2(page);
    await page.goto("/app/v2/");
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Auditar" })).toHaveAccessibleDescription(phrase("Auditar"));
    await expect(page.getByRole("link", { name: "Condiciones de uso" })).toHaveAttribute("href", TERMS);
    await expectFitsAndShoot(page, "v2-entrada");
    await page.getByLabel("Dominio a analizar").fill(HOST);
    await page.getByLabel("Dominio a analizar").press("Enter");
    await expect(page).toHaveURL(`/app/v2/?audit-job=${JOB}&audit-host=${HOST}`);
    expect(requests).toEqual([{ targetUrl: `https://${HOST}/` }]);
    const retry = page.getByRole("button", { name: "Reintentar" });
    await expect(retry).toHaveAccessibleDescription(phrase("Reintentar"));
    await expectFitsAndShoot(page, "v2-reintentar");
    await retry.click();
    await expect.poll(() => requests.length).toBe(2);
  });

  test(`/app/ pide el análisis con un solo clic (${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const requests: unknown[] = [];
    await mockPortal(page, requests, { state: "queued", jobId: JOB });
    await searchPortal(page);
    expect(requests).toEqual([]);
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    const button = page.getByRole("button", { name: "Solicitar análisis" });
    await expect(button).toHaveAccessibleDescription(phrase("Solicitar análisis"));
    await expectFitsAndShoot(page, "v1-solicitar");
    await button.click();
    await expect.poll(() => requests).toEqual([{ targetUrl: `https://${HOST}/` }]);
  });

  test(`/app/ explica que el resultado es de un informe ya existente (${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockPortal(page, [], { state: "cached" });
    await searchPortal(page);
    await page.getByRole("button", { name: "Solicitar análisis" }).click();
    await expect(page.getByText("Este resultado corresponde a un informe ya existente. No se inicia un análisis nuevo con esta consulta.")).toBeVisible();
    const shotsDir = process.env.DS_E2E_SHOTS_DIR;
    if (shotsDir) await shoot(page, `${shotsDir}/v1-existente-${width}.png`);
  });

  test(`la página de condiciones de uso se lee (${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await serveStaticHome(page);
    await page.goto(`${E2E_ORIGIN}${TERMS}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Qué puedes pedir");
    const contact = page.getByRole("link", { name: "contacto@desarrolloseguro.org" });
    await expect(contact).toHaveCount(2);
    for (const link of await contact.all()) await expect(link).toBeVisible();
    if (width > 320) expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const shotsDir = process.env.DS_E2E_SHOTS_DIR;
    if (shotsDir) await shoot(page, `${shotsDir}/condiciones-${width}.png`);
  });
}
