import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { E2E_ORIGIN } from "./support/e2e-origin.js";
import { borderContrasts, textContrasts } from "./support/text-contrast.js";

// Los mensajes de error se leen en los dos temas y en móvil y escritorio (WCAG 1.4.3, texto normal: 4,5:1).
// El borde del aviso de la casilla de autorización se distingue además a 3:1 (WCAG 1.4.11).
// DS_E2E_SHOTS_DIR (opcional) guarda capturas fuera del repositorio.
const MIN_CONTRAST = 4.5;
const MIN_BORDER_CONTRAST = 3;
const V2_API = "**/api/desarrollo-seguro/v1/public-audit-v2";
const HOST = "example.org";
const JOB = "11111111-1111-4111-8111-111111111111";
// Literal del dictamen 38, punto 8.
const MISSING_AUTHORIZATION = "Debes confirmar que eres titular del sitio o que tienes autorización para solicitar este análisis. El análisis no se iniciará hasta que confirmes esta autorización.";

type Screen = { name: string; open: (page: Page) => Promise<Locator> };

const failedJob = {
  jobId: JOB, hostname: HOST, state: "failed", queuedAt: "2026-12-15T10:00:00.000Z", startedAt: "2026-12-15T10:00:05.000Z",
  finishedAt: "2026-12-15T10:01:00.000Z", progress: null, errorCode: "capture_failed", failureCategory: null, reportId: null,
};

const portalStatus = (state: "failed" | "not_scanned") => ({
  hostname: HOST, enrollment: "on_demand", state, failureCode: state === "failed" ? "broker_failed" : null,
  activeJobId: null, lastReport: null, checkedAt: "2026-11-11T00:00:00.000Z",
});

async function searchPortal(page: Page): Promise<void> {
  await page.goto("/app/");
  await page.getByRole("textbox", { name: "URL HTTPS que quieres auditar" }).fill(`https://${HOST}/`);
  await page.getByRole("button", { name: "Consultar informe" }).click();
}

const SCREENS: Screen[] = [
  {
    name: "entrada-direccion-no-valida",
    open: async (page) => {
      await page.goto("/app/v2/");
      await page.getByLabel("Dominio a analizar").fill("miweb");
      await page.getByRole("checkbox").check();
      await page.getByRole("button", { name: "Auditar" }).click();
      return page.getByRole("alert");
    },
  },
  {
    name: "historial-dominio-no-valido",
    open: async (page) => {
      await page.goto("/app/v2/?view=history");
      await page.getByLabel("Dominio", { exact: true }).fill("miweb");
      await page.getByRole("button", { name: "Buscar informes" }).click();
      return page.getByRole("alert");
    },
  },
  {
    name: "historial-servidor",
    open: async (page) => {
      await page.route(`${V2_API}/domains/${HOST}/history`, (route) => route.fulfill({ status: 500, json: {} }));
      await page.goto(`/app/v2/?audit-host=${HOST}`);
      return page.getByRole("alert");
    },
  },
  {
    name: "informe-identificador-no-valido",
    open: async (page) => {
      await page.goto("/app/v2/?audit-report=no-es-un-informe");
      return page.getByRole("alert");
    },
  },
  {
    name: "informe-no-mostrable",
    open: async (page) => {
      await page.goto("/app/e2e/harness/report-invalid.html");
      return page.getByRole("alert");
    },
  },
  {
    name: "progreso-enlace-no-valido",
    open: async (page) => {
      await page.goto("/app/v2/?audit-job=no-es-un-trabajo");
      return page.getByRole("alert");
    },
  },
  {
    name: "progreso-reintento-fallido",
    open: async (page) => {
      await page.route(`${V2_API}/domains/${HOST}/jobs/${JOB}`, (route) => route.fulfill({ json: failedJob }));
      await page.route(`${V2_API}/domains/${HOST}/analysis-requests`, (route) => route.fulfill({ status: 500, json: {} }));
      await page.goto(`/app/v2/?audit-job=${JOB}&audit-host=${HOST}`);
      await page.getByRole("button", { name: "Reintentar" }).click();
      return page.getByRole("alert");
    },
  },
  {
    name: "portal-consulta-no-disponible",
    open: async (page) => {
      await page.route(`**/domains/${HOST}/status*`, (route) => route.fulfill({ status: 500, json: {} }));
      await searchPortal(page);
      return page.getByRole("alert");
    },
  },
  {
    name: "portal-analisis-fallido",
    open: async (page) => {
      await page.route(`**/domains/${HOST}/status*`, (route) => route.fulfill({ json: portalStatus("failed") }));
      await page.route(`**/domains/${HOST}/history`, (route) => route.fulfill({ json: [] }));
      await searchPortal(page);
      return page.getByRole("alert").first();
    },
  },
  {
    name: "portal-solicitud-fallida",
    open: async (page) => {
      await page.route(`**/domains/${HOST}/status*`, (route) => route.fulfill({ json: portalStatus("not_scanned") }));
      await page.route(`**/domains/${HOST}/history`, (route) => route.fulfill({ json: [] }));
      await page.route("**/analysis-requests", (route) => route.fulfill({ status: 500, json: {} }));
      await searchPortal(page);
      await page.getByRole("checkbox").check();
      await page.getByRole("button", { name: "Solicitar análisis" }).click();
      return page.getByRole("alert");
    },
  },
];

// Las pantallas que piden un análisis comparten la casilla: sin marcarla, el envío muestra su aviso.
const UNCHECKED_AUTHORIZATION: Screen[] = [
  {
    name: "entrada-sin-autorizacion",
    open: async (page) => {
      await page.goto("/app/v2/");
      await page.getByLabel("Dominio a analizar").fill(HOST);
      await page.getByRole("button", { name: "Auditar" }).click();
      return page.getByRole("alert");
    },
  },
  {
    name: "progreso-sin-autorizacion",
    open: async (page) => {
      await page.route(`${V2_API}/domains/${HOST}/jobs/${JOB}`, (route) => route.fulfill({ json: failedJob }));
      await page.goto(`/app/v2/?audit-job=${JOB}&audit-host=${HOST}`);
      await page.getByRole("button", { name: "Reintentar" }).click();
      return page.getByRole("alert");
    },
  },
  {
    name: "portal-sin-autorizacion",
    open: async (page) => {
      await page.route(`**/domains/${HOST}/status*`, (route) => route.fulfill({ json: portalStatus("not_scanned") }));
      await page.route(`**/domains/${HOST}/history`, (route) => route.fulfill({ json: [] }));
      await searchPortal(page);
      await page.getByRole("button", { name: "Solicitar análisis" }).click();
      const message = page.getByRole("alert");
      await expect(message).toHaveText(MISSING_AUTHORIZATION);
      return message;
    },
  },
];

async function openThemed(browser: Browser, width: number, colorScheme: "light" | "dark"): Promise<Page> {
  const context = await browser.newContext({ colorScheme, viewport: { width, height: 900 } });
  await context.addCookies([{ name: "ds-first-entry-notice-dismissed", value: "1", url: `${E2E_ORIGIN}/`, sameSite: "Lax" }]);
  return context.newPage();
}

// El claro se marca con data-theme="light"; en oscuro el atributo falta o vale "dark".
async function expectTheme(page: Page, colorScheme: "light" | "dark"): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.getAttribute("data-theme") === "light")).toBe(colorScheme === "light");
}

for (const width of [390, 1440]) {
  for (const colorScheme of ["light", "dark"] as const) {
    for (const { name, open } of SCREENS) {
      test(`mensaje de error legible: ${name} (${width}, ${colorScheme})`, async ({ browser }) => {
        const page = await openThemed(browser, width, colorScheme);
        const message = await open(page);
        await expect(message).toBeVisible();
        await expectTheme(page, colorScheme);

        const contrasts = await textContrasts(message);
        console.log(`${name} ${width} ${colorScheme}: ${contrasts.map(({ ratio }) => ratio).join(" ")}`);
        const shotsDir = process.env.DS_E2E_SHOTS_DIR;
        if (shotsDir) await page.screenshot({ path: `${shotsDir}/${name}-${width}-${colorScheme}.png`, animations: "disabled", fullPage: true });

        expect(contrasts.length).toBeGreaterThan(0);
        expect(contrasts.filter(({ ratio }) => ratio < MIN_CONTRAST)).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.context().close();
      });
    }
    for (const { name, open } of UNCHECKED_AUTHORIZATION) {
      test(`borde de error visible: ${name} (${width}, ${colorScheme})`, async ({ browser }) => {
        const page = await openThemed(browser, width, colorScheme);
        const message = await open(page);
        await expect(message).toHaveClass("ds-authorization__error");
        await expectTheme(page, colorScheme);

        const border = await borderContrasts(message);
        console.log(`${name} ${width} ${colorScheme}: borde fuera ${border.outside} dentro ${border.inside}`);
        const shotsDir = process.env.DS_E2E_SHOTS_DIR;
        if (shotsDir) await page.screenshot({ path: `${shotsDir}/${name}-${width}-${colorScheme}.png`, animations: "disabled", fullPage: true });

        expect(border.width).toBeGreaterThanOrEqual(1);
        expect(border.outside).toBeGreaterThanOrEqual(MIN_BORDER_CONTRAST);
        expect(border.inside).toBeGreaterThanOrEqual(MIN_BORDER_CONTRAST);
        expect((await textContrasts(message)).filter(({ ratio }) => ratio < MIN_CONTRAST)).toEqual([]);
        await page.context().close();
      });
    }
  }
}
