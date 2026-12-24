import { expect, test } from "@playwright/test";
import { E2E_HOST } from "./support/e2e-origin.js";

// ACC1: tarjeta «Accesibilidad» del resumen «Notas por partes» montada en un harness aislado, con el estado que
// resuelve `resolveAccessibilityCardState` desde las mediciones. Solo se admiten peticiones al host local.
// DS_E2E_SHOTS_DIR (opcional) guarda capturas de la tarjeta fuera del repositorio.
const HARNESS = "/app/e2e/harness/accessibility-card.html";
const VIEWPORTS = [
  { name: "movil", width: 390, height: 844 },
  { name: "escritorio", width: 1440, height: 900 },
] as const;
const CASES = [
  { id: "measured", state: "Medida" },
  { id: "not-evaluated", state: "No evaluada" },
  { id: "not-applicable", state: "No aplica" },
] as const;

for (const item of CASES) {
  for (const { name, width, height } of VIEWPORTS) {
    test(`tarjeta accesibilidad «${item.id}» (${name})`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme: "light", viewport: { width, height } });
      const page = await context.newPage();
      const hosts = new Set<string>();
      page.on("request", (request) => hosts.add(new URL(request.url()).host));
      await page.goto(`${HARNESS}?case=${item.id}`);
      const row = page.locator('[data-dimension="accessibility"]');
      await expect(row).toBeVisible();
      await expect(row.locator(".ds-dimension-summary__state")).toHaveText(item.state);
      // Sin cifra ni anillo de nota: el texto de la fila no contiene dígitos.
      expect(await row.innerText()).not.toMatch(/\d/u);
      expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
      const shotsDir = process.env.DS_E2E_SHOTS_DIR;
      if (shotsDir) {
        await page.locator(".ds-dimension-summary").screenshot({
          path: `${shotsDir}/acc1-tarjeta-${item.id}-${width}.png`,
          animations: "disabled",
        });
      }
      expect([...hosts]).toEqual([E2E_HOST]);
      await context.close();
    });
  }
}

test("sin datos de accesibilidad la fila conserva «Próximamente»", async ({ page }) => {
  await page.goto(`${HARNESS}?case=legacy`);
  const row = page.locator('[data-dimension="accessibility"]');
  await expect(row.locator(".ds-dimension-summary__state")).toHaveText("Próximamente");
});
