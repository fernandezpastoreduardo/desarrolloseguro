import { expect, test, type Browser, type Page } from "@playwright/test";
import { E2E_ORIGIN } from "./support/e2e-origin.js";

// Recorrido de la home estática: formulario → /app/?url=<valor> → el portal consulta ese dominio.
// La home la publica el globalSetup (home-static-global-setup.mjs) en test-results/home-e2e;
// Vite solo sirve /app/. Así la CSP real de la home (form-action 'self') se aplica en el recorrido.
const ORIGIN = E2E_ORIGIN;
const HOME_URL = `${ORIGIN}/desarrollo-seguro/`;
const FIELD_NAME = "Dirección de la web a analizar";
const FINAL_FIELD_NAME = "Dirección de tu web para escanearla";
const FINAL_SEARCH_NAME = "Analizar una web desde la llamada final";
const PORTAL_FIELD_NAME = "URL HTTPS que quieres auditar";
const HOME_BUILD_DIRECTORY = "home-e2e";

// Hay dos formularios con el mismo botón: cada uno se localiza por su landmark search con nombre exacto.
function heroSearch(page: Page) {
  return page.getByRole("search", { name: "Analizar una web", exact: true });
}

function finalSearch(page: Page) {
  return page.getByRole("search", { name: FINAL_SEARCH_NAME, exact: true });
}

async function serveStaticHome(page: Page) {
  const buildRoot = `${test.info().project.outputDir}/${HOME_BUILD_DIRECTORY}`;
  await page.context().addCookies([{
    name: "ds-first-entry-notice-dismissed",
    value: "1",
    url: `${ORIGIN}/`,
    sameSite: "Lax",
  }]);
  await page.route(`${ORIGIN}/desarrollo-seguro/**`, async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    await route.fulfill({ path: `${buildRoot}${pathname.endsWith("/") ? `${pathname}index.html` : pathname}` });
  });
  await page.route("**/app/assets/site-*.css", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    await route.fulfill({ path: `${buildRoot}/assets/${pathname.slice(pathname.lastIndexOf("/") + 1)}` });
  });
}

async function openHome(browser: Browser, reducedMotion: "reduce" | "no-preference" = "no-preference") {
  const context = await browser.newContext({ reducedMotion });
  const page = await context.newPage();
  await serveStaticHome(page);
  await page.goto(HOME_URL);
  await expect(page.getByRole("textbox", { name: FIELD_NAME })).toBeVisible();
  return { context, page };
}

test("a reserved example domain from the home reaches the portal, which rejects it as non-public", async ({ browser }) => {
  // core/scan-target-url.ts rechaza los TLD reservados (.example): el formulario navega, pero /app/ no inicia la consulta.
  const { context, page } = await openHome(browser);
  await page.getByRole("textbox", { name: FIELD_NAME }).fill("tienda.example");
  await heroSearch(page).getByRole("button", { name: "Escanear" }).click();

  await expect(page).toHaveURL(`${ORIGIN}/app/?url=tienda.example`);
  await expect(page.getByRole("textbox", { name: PORTAL_FIELD_NAME })).toHaveValue("https://tienda.example");
  await expect(page.getByText("Escribe una dirección HTTPS pública válida, por ejemplo cualquierdominio.com.")).toBeVisible();
  await context.close();
});

test("a public domain sent from the home starts the portal's status lookup for that domain", async ({ browser }) => {
  const { context, page } = await openHome(browser);
  const statusRequests: string[] = [];
  await page.route("**/domains/shop.example.org/status*", async (route) => {
    statusRequests.push(route.request().url());
    await route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });

  await page.getByRole("textbox", { name: FIELD_NAME }).fill("shop.example.org");
  await heroSearch(page).getByRole("button", { name: "Escanear" }).click();

  await expect(page).toHaveURL(`${ORIGIN}/app/?url=shop.example.org`);
  await expect(page.getByRole("textbox", { name: PORTAL_FIELD_NAME })).toHaveValue("https://shop.example.org/");
  await expect.poll(() => statusRequests.length, { timeout: 10_000 }).toBeGreaterThan(0);
  expect(statusRequests[0]).toContain("targetUrl=https%3A%2F%2Fshop.example.org");
  await context.close();
});

test("an empty home field is blocked by native validation and does not navigate", async ({ browser }) => {
  const { context, page } = await openHome(browser);
  await heroSearch(page).getByRole("button", { name: "Escanear" }).click();

  expect(page.url()).toBe(HOME_URL);
  const valueMissing = await page.getByRole("textbox", { name: FIELD_NAME })
    .evaluate((input) => (input as HTMLInputElement).validity.valueMissing);
  expect(valueMissing).toBe(true);
  await context.close();
});

test("the placeholder rotates example domains without writing the field value", async ({ browser }) => {
  const { context, page } = await openHome(browser);
  const field = page.getByRole("textbox", { name: FIELD_NAME });
  await expect.poll(() => field.getAttribute("placeholder"), { timeout: 8_000 }).not.toBe("tu-web.example");
  await expect(field).toHaveValue("");

  await field.focus();
  const placeholderOnFocus = await field.getAttribute("placeholder");
  await page.waitForTimeout(3_200);
  await expect(field).toHaveAttribute("placeholder", placeholderOnFocus ?? "");
  await expect(field).toHaveValue("");
  await context.close();
});

test("with reduced motion the placeholder stays still", async ({ browser }) => {
  const { context, page } = await openHome(browser, "reduce");
  const field = page.getByRole("textbox", { name: FIELD_NAME });
  await page.waitForTimeout(3_200);
  await expect(field).toHaveAttribute("placeholder", "tu-web.example");
  await context.close();
});

test("the final call form sends a public domain to /app/ and starts the same lookup", async ({ browser }) => {
  const { context, page } = await openHome(browser);
  const statusRequests: string[] = [];
  await page.route("**/domains/shop.example.org/status*", async (route) => {
    statusRequests.push(route.request().url());
    await route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });

  await finalSearch(page).getByRole("textbox", { name: FINAL_FIELD_NAME }).fill("shop.example.org");
  await finalSearch(page).getByRole("button", { name: "Escanear" }).click();

  await expect(page).toHaveURL(`${ORIGIN}/app/?url=shop.example.org`);
  await expect(page.getByRole("textbox", { name: PORTAL_FIELD_NAME })).toHaveValue("https://shop.example.org/");
  await expect.poll(() => statusRequests.length, { timeout: 10_000 }).toBeGreaterThan(0);
  expect(statusRequests[0]).toContain("targetUrl=https%3A%2F%2Fshop.example.org");
  await context.close();
});
