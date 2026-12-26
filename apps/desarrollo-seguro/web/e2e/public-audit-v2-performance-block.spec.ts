import { expect, test } from "@playwright/test";
import { PERFORMANCE_RATING_SOURCES } from "../src/public-audit-v2/copy/performance-rating-copy.js";
import { E2E_HOST } from "./support/e2e-origin.js";

// F1: bloque «Cuánto tarda en cargar» montado aislado (el recorrido del informe completo está en public-audit-v2-performance-report.spec.ts). Solo se admiten peticiones al
// host local. DS_E2E_SHOTS_DIR (opcional) guarda capturas del bloque fuera del repositorio.
const HARNESS = "/app/e2e/harness/performance-block.html";
const VIEWPORTS = [{ name: "movil", width: 390, height: 844 }, { name: "escritorio", width: 1440, height: 900 }] as const;
const SCHEMES = ["light", "dark"] as const;
const CASES = [
  { id: "both", state: "Medido", articles: 2, tiles: 12, comparison: false },
  { id: "partial", state: "Incompleto", articles: 2, tiles: 11, comparison: false },
  { id: "budget", state: "Incompleto", articles: 2, tiles: 6, comparison: false },
  { id: "failed", state: "Incompleto", articles: 2, tiles: 6, comparison: false },
  { id: "none", state: "No medido", articles: 2, tiles: 0, comparison: false },
] as const;

for (const item of CASES) {
  for (const { name, width, height } of VIEWPORTS) {
    for (const colorScheme of SCHEMES) {
      test(`rendimiento «${item.id}» (${name}, ${colorScheme})`, async ({ browser }) => {
        const context = await browser.newContext({ colorScheme, viewport: { width, height } });
        const page = await context.newPage();
        const hosts = new Set<string>();
        page.on("request", (request) => hosts.add(new URL(request.url()).host));
        await page.goto(`${HARNESS}?case=${item.id}`);
        const block = page.getByRole("region", { name: "Cuánto tarda en cargar" });
        await expect(block).toBeVisible();
        await expect(block.locator(".ds-report-block__badges")).toContainText(item.state);
        await expect(block.getByRole("article")).toHaveCount(item.articles);
        await expect(block.locator(".ds-metric-tile[data-state='measured']")).toHaveCount(item.tiles);
        await expect(block.locator(".ds-performance__comparison")).toHaveCount(item.comparison ? 1 : 0);
        await expect(block.locator("details")).not.toHaveAttribute("open", "");
        // Los únicos enlaces son las fuentes de los umbrales (dictamen 52); no se cargan, solo se ofrecen.
        const hrefs = await page.locator("a[href]").evaluateAll((links) => links.map((link) => link.getAttribute("href")));
        expect(hrefs).toEqual(PERFORMANCE_RATING_SOURCES.map(({ href }) => href));
        expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
        const shotsDir = process.env.DS_E2E_SHOTS_DIR;
        if (shotsDir) {
          await block.screenshot({ path: `${shotsDir}/captura-${width}-${colorScheme}-${item.id}.png`, animations: "disabled" });
          if (item.id === "both") {
            await block.locator("summary").click();
            await expect(block.locator("details")).toHaveAttribute("open", "");
            expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
            await block.screenshot({ path: `${shotsDir}/captura-${width}-${colorScheme}-tecnico-abierto.png`, animations: "disabled" });
          }
        }
        expect([...hosts]).toEqual([E2E_HOST]);
        await context.close();
      });
    }
  }
}

test("sin performanceMeasurements el bloque no se pinta y no deja hueco", async ({ page }) => {
  await page.goto(`${HARNESS}?case=absent`);
  await expect(page.getByRole("main")).toBeVisible();
  await expect(page.locator("#performance")).toHaveCount(0);
});
