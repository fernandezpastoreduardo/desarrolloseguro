import { expect, test } from "@playwright/test";
import { publicAuditReportV2Fixture } from "../src/public-audit-v2/report/public-audit-report-test-fixture.js";

// Vistas del informe (public-audit-v2-report-redesign.md §3): navegación, «Atrás», recarga, foco y slug desconocido.
const REPORT = "123e4567-e89b-42d3-a456-426614174200";
const API = `**/api/desarrollo-seguro/v1/public-audit-v2/reports/${REPORT}`;
const URL_BASE = `/app/v2/?audit-report=${REPORT}&audit-host=example.org`;
const VIEWS = [{ slug: "cookies", title: "Cookies y aviso" }, { slug: "conexiones", title: "Con quién se conecta" }] as const;

for (const { width, height } of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`vistas del informe (${width}, ${colorScheme})`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme, viewport: { width, height } });
      const page = await context.newPage();
      let loads = 0;
      const external: string[] = [];
      page.on("request", (request) => {
        const { hostname, protocol } = new URL(request.url());
        if (protocol.startsWith("http") && hostname !== "127.0.0.1") external.push(request.url());
      });
      await page.route(API, (route) => { loads += 1; return route.fulfill({ json: publicAuditReportV2Fixture("browser-state") }); });
      await page.goto(URL_BASE);
      await expect(page.locator(".ds-audit-report__columns:not([aria-busy])")).toBeVisible();

      // El servidor de desarrollo monta dos veces (StrictMode): lo que importa es que cambiar de vista no vuelva a pedirlo.
      const loaded = loads;
      for (const { slug, title } of VIEWS) {
        await page.locator(".ds-report-views").getByRole("link", { name: title }).press("Enter");
        const heading = page.getByRole("heading", { level: 1, name: title });
        await expect(heading).toBeFocused();
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
        expect(new URL(page.url()).searchParams.get("audit-view")).toBe(slug);
        await expect(page.locator('a[href^="#"]:not(.ds-skip-link)')).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
        await page.goBack();
        await expect(page.getByRole("heading", { level: 1, name: "example.org" })).toBeVisible();
      }
      expect(loads).toBe(loaded);

      // Recargar una vista la reconstruye desde la URL; un slug desconocido muestra el resumen.
      await page.goto(`${URL_BASE}&audit-view=cookies`);
      await page.reload();
      await expect(page.getByRole("heading", { level: 1, name: "Cookies y aviso" })).toBeVisible();
      await page.getByRole("link", { name: "‹ example.org" }).click();
      await expect(page.getByRole("heading", { level: 1, name: "example.org" })).toBeVisible();
      await page.goto(`${URL_BASE}&audit-view=nada`);
      await expect(page.getByRole("heading", { level: 1, name: "example.org" })).toBeVisible();
      expect(external).toEqual([]);
      await context.close();
    });
  }
}
