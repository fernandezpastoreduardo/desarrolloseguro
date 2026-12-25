import { expect, test } from "@playwright/test";
import { E2E_HOST } from "./support/e2e-origin.js";

// Bloque «Transparencia» montado con el registro real del informe. Solo se admiten peticiones al host local.
// DS_E2E_SHOTS_DIR (opcional) guarda capturas fuera del repositorio.
const HARNESS = "/app/e2e/harness/transparency-block.html";
const VIEWPORTS = [{ name: "movil", width: 390, height: 844, columns: 2 }, { name: "escritorio", width: 1440, height: 900, columns: 4 }] as const;
const CASES = [
  { id: "full", categories: 17, signals: 5 },
  { id: "clean", categories: 0, signals: 0 },
  { id: "none", categories: 0, signals: 0 },
] as const;

for (const item of CASES) {
  for (const { name, width, height, columns } of VIEWPORTS) {
    for (const colorScheme of ["light", "dark"] as const) {
      test(`transparencia «${item.id}» (${name}, ${colorScheme})`, async ({ browser }) => {
        const context = await browser.newContext({ colorScheme, viewport: { width, height } });
        const page = await context.newPage();
        const hosts = new Set<string>();
        page.on("request", (request) => hosts.add(new URL(request.url()).host));
        await page.goto(`${HARNESS}?case=${item.id}`);
        const block = page.getByRole("region", { name: "Transparencia" });
        await expect(block.getByText("No cuenta en la nota global todavía")).toBeVisible();
        await expect(block.locator("[data-category]")).toHaveCount(item.categories);
        await expect(block.locator("[data-signal]")).toHaveCount(item.signals);
        if (item.id === "full") {
          const tracks = await block.locator(".ds-transparency__grid").first()
            .evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(" ").length);
          expect(tracks).toBe(columns);
          // Desplegable con teclado.
          const fold = block.locator("[data-category] details").first();
          await fold.locator("summary").focus();
          await page.keyboard.press("Enter");
          await expect(fold).toHaveAttribute("open", "");
          await expect(fold).toContainText("2 de 812 socios lo declaran");
          const closed = block.locator("details:not([open]) > summary");
          while (await closed.count() > 0) await closed.first().click();
          // Datos declarados: la etiqueta a la vista y la frase del sitio, plegada hasta aquí, ya abierta.
          await expect(block.locator("[data-declared]")).toHaveCount(2);
          await expect(block.locator("[data-declared] blockquote")).toBeVisible();
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
        const shotsDir = process.env.DS_E2E_SHOTS_DIR;
        if (shotsDir) await block.screenshot({ path: `${shotsDir}/tr-${item.id}-${width}-${colorScheme}.png`, animations: "disabled" });
        expect([...hosts]).toEqual([E2E_HOST]);
        await context.close();
      });
    }
  }
}

test("sin transparencyMeasurement el bloque no se pinta", async ({ page }) => {
  await page.goto(`${HARNESS}?case=empty`);
  await expect(page.getByRole("main")).toBeVisible();
  await expect(page.locator("#transparency")).toHaveCount(0);
});
