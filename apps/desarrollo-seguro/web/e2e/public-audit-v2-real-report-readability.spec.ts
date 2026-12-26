import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

// Informes reales del laboratorio (2026-12-25), con el dominio sustituido. Fijan lo que una persona sin conocimientos lee.
const load = (name: string): { reportId: string; hostname: string } =>
  JSON.parse(readFileSync(new URL(`./fixtures/real-reports/${name}.json`, import.meta.url), "utf8"));

async function open(page: Page, name: string): Promise<void> {
  const report = load(name);
  await page.route("**/public-audit-v2/reports/*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(report) }));
  await page.goto(`/app/v2/?audit-report=${report.reportId}&audit-host=${report.hostname}`);
  await expect(page.getByRole("heading", { level: 1, name: report.hostname })).toBeVisible();
}

for (const [scheme, width] of [["light", 1280], ["dark", 390], ["light", 320]] as const) {
  test.describe(`${scheme} ${width}`, () => {
    test.use({ colorScheme: scheme, viewport: { width, height: 900 } });

    test("old complete report: shows the previous-rubric notice, connection rows measured, counts not doubled, no horizontal scroll", async ({ page }) => {
      await open(page, "complete-no-violation");
      await expect(page.getByText("Rúbrica anterior")).toHaveCount(1);
      const checks = page.getByRole("list", { name: "Comprobaciones de la conexión" });
      await expect(checks.getByRole("listitem")).toHaveCount(4);
      for (const row of await checks.getByRole("listitem").all()) await expect(row).toHaveAttribute("data-state", "measured");
      await expect(checks.getByText("Incompleto")).toHaveCount(0);
      await expect(page.locator(".ds-dimension-summary__state").filter({ hasText: /^(Próximamente|Previsto)$/u })).toHaveCount(3);
      await expect(page.getByRole("heading", { name: "Lo que debes saber" })).toBeVisible();
      await expect(page.getByText(/Todas las fases se completaron/u)).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "Fuentes" })).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

      await page.getByRole("link", { name: "Cookies y aviso" }).click();
      // Nueve cookies distintas, no dieciocho: la captura de dos perfiles no se suma.
      const stats = page.getByRole("region", { name: /Qué guarda tu navegador/u }).first();
      await expect(stats.getByText("18")).toHaveCount(0);
      await expect(page.getByText(/no forman parte de esta versión del informe/u)).toHaveCount(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    });

    test("old report without the notice measurement is inconclusive and shows no global figure", async ({ page }) => {
      await open(page, "complete-provisional-violation");
      await expect(page.getByRole("region", { name: "No concluyente" })).toContainText("No se aplica el tope de 50.");
      await expect(page.getByRole("img", { name: "Evaluación global: sin nota" })).toBeVisible();
      await expect(page.getByText("nota provisional")).toHaveCount(0);
      await expect(page.getByText("Rúbrica anterior")).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    });
  });
}
