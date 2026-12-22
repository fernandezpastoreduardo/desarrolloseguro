import { expect, test } from "@playwright/test";
import { E2E_HOST } from "./support/e2e-origin.js";

// F2: bloque «Accesibilidad» montado con el registro real del informe. Solo se admiten peticiones al host local.
// DS_E2E_SHOTS_DIR (opcional) guarda capturas del bloque fuera del repositorio.
const HARNESS = "/app/e2e/harness/accessibility-block.html";
const VIEWPORTS = [{ name: "movil", width: 390, height: 844 }, { name: "escritorio", width: 1440, height: 900 }] as const;
const SCHEMES = ["light", "dark"] as const;
const CASES = [
  { id: "issues", state: "Medido", facts: 7, global: false },
  { id: "single", state: "Incompleto", facts: 2, global: false },
  { id: "unconfirmed", state: "Medido", facts: 0, global: false },
  { id: "none", state: "No medido", facts: 0, global: false },
  { id: "clean", state: "Medido", facts: 0, global: true },
] as const;

for (const item of CASES) {
  for (const { name, width, height } of VIEWPORTS) {
    for (const colorScheme of SCHEMES) {
      test(`accesibilidad «${item.id}» (${name}, ${colorScheme})`, async ({ browser }) => {
        const context = await browser.newContext({ colorScheme, viewport: { width, height } });
        const page = await context.newPage();
        const hosts = new Set<string>();
        page.on("request", (request) => hosts.add(new URL(request.url()).host));
        await page.goto(`${HARNESS}?case=${item.id}`);
        const block = page.getByRole("region", { name: "Comprobaciones automáticas de accesibilidad" });
        await expect(block).toBeVisible();
        await expect(block.locator(".ds-report-block__badges")).toContainText(item.state);
        await expect(block.getByRole("article")).toHaveCount(2);
        await expect(block.locator("[data-fact]")).toHaveCount(item.facts);
        await expect(block.locator(".ds-accessibility__global")).toHaveCount(item.global ? 1 : 0);
        await expect(block.locator("[data-literal]")).toHaveCount(6);
        await expect(block.locator("details")).not.toHaveAttribute("open", "");
        expect(await page.locator("a[href]").count()).toBe(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
        const shotsDir = process.env.DS_E2E_SHOTS_DIR;
        if (shotsDir) {
          await block.screenshot({ path: `${shotsDir}/f2-${item.id}-${width}-${colorScheme}.png`, animations: "disabled" });
          if (item.id === "issues") {
            await block.locator("summary").click();
            await expect(block.locator("details")).toHaveAttribute("open", "");
            expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
            await block.screenshot({ path: `${shotsDir}/f2-tecnico-abierto-${width}-${colorScheme}.png`, animations: "disabled" });
          }
        }
        expect([...hosts]).toEqual([E2E_HOST]);
        await context.close();
      });
    }
  }
}

test("sin accessibilityMeasurements el bloque no se pinta y no deja hueco", async ({ page }) => {
  await page.goto(`${HARNESS}?case=empty`);
  await expect(page.getByRole("main")).toBeVisible();
  await expect(page.locator("#accessibility")).toHaveCount(0);
});
