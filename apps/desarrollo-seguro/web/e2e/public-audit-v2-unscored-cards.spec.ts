import { expect, test } from "@playwright/test";
import { ACCESSIBILITY_CASES } from "../src/public-audit-v2/report/blocks/accessibility-fixtures.js";
import { TRANSPARENCY_CASES } from "../src/public-audit-v2/report/blocks/transparency-fixtures.js";
import { reportWithScoreV3 } from "../src/public-audit-v2/report/blocks/verdict-score-v3-fixtures.js";
import { E2E_HOST } from "./support/e2e-origin.js";
import { prepareReportShotsPage } from "./support/report-shots.js";

// Tarjetas «Accesibilidad» y «Transparencia» de «Notas por partes» en móvil: peso cero, dicho en la propia tarjeta.
// La API se simula con page.route; solo se admiten peticiones al host local. DS_E2E_SHOTS_DIR (opcional) guarda capturas.
const HOST = "example.org";
const REPORT = "123e4567-e89b-42d3-a456-426614174200";
const API = "**/api/desarrollo-seguro/v1/public-audit-v2";

for (const width of [320, 375, 390] as const) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`tarjetas que no puntúan (móvil ${width}, ${colorScheme})`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme, viewport: { width, height: 812 } });
      const page = await context.newPage();
      const hosts = new Set<string>();
      page.on("request", (request) => hosts.add(new URL(request.url()).host));
      const shotsDir = process.env.DS_E2E_SHOTS_DIR;
      if (shotsDir) await prepareReportShotsPage(page);
      const report = {
        ...reportWithScoreV3({ score: 70 }),
        accessibilityMeasurements: ACCESSIBILITY_CASES.noeval(),
        transparencyMeasurement: TRANSPARENCY_CASES.full(),
      };
      await page.route(`${API}/reports/${REPORT}`, (route) => route.fulfill({ json: report }));
      await page.goto(`/app/v2/?audit-report=${REPORT}&audit-host=${HOST}`);
      await expect(page.getByRole("heading", { level: 1, name: HOST })).toBeVisible();
      const texts = {
        accessibility: ["No puntúa en esta versión", "Incidencias en 1 de 6 comprobaciones", "Alguna comprobación quedó sin hacer"],
        transparency: ["No puntúa en esta versión", "Detalle en su apartado"],
      };
      for (const [dimension, lines] of Object.entries(texts)) {
        const card = page.locator(`.ds-dimension-summary__item[data-dimension="${dimension}"]`);
        for (const text of lines) await expect(card.getByText(text, { exact: true })).toBeVisible();
        await expect(card.locator(".ds-dimension-summary__meter")).toHaveCount(0);
        await expect(card).toHaveCSS("border-top-style", "solid");
        expect(await card.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
      // Los bloques de debajo cargan después: sin esperarlos, la comprobación dependía de cuál llegase antes.
      await expect(page.locator("h3.ds-data-flows__host")).toBeAttached();
      await expect(page.getByRole("heading", { name: "De dónde sale lo que ves" })).toBeAttached();
      // Ningún nombre de dimensión ni título se parte a mitad de palabra (un nombre de servidor se parte en sus puntos).
      const broken = await page.locator(".ds-dimension-summary__name, h2, h3, h4").evaluateAll((elements) => elements.flatMap((element) => {
        const found: string[] = [];
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
          for (const word of (node.textContent ?? "").matchAll(/\p{L}+/gu)) {
            const range = document.createRange();
            range.setStart(node, word.index);
            range.setEnd(node, word.index + word[0].length);
            const lines = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));
            if (lines.size > 1) found.push(word[0]);
          }
        }
        return found;
      }));
      expect(broken).toEqual([]);
      if (shotsDir) await page.locator(".ds-dimension-summary").screenshot({ path: `${shotsDir}/no-puntua-${width}-${colorScheme}.png` });
      expect([...hosts]).toEqual([E2E_HOST]);
      await context.close();
    });
  }
}
