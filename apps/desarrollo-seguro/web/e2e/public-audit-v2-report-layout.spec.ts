import { expect, test, type Page } from "@playwright/test";
import { publicAuditReportV2Fixture } from "../src/public-audit-v2/report/public-audit-report-test-fixture.js";

// Maquetación del informe V2 con todos los plegables abiertos: sin desbordamiento horizontal y sin palabras partidas
// a media palabra. La API se simula con page.route. El host es largo y sin puntos intermedios, como los del laboratorio.
const HOST = "scan-a617ab5e8fb1a56e07f70b68312edb50a617ab5e8fb1.example.org";
const REPORT = "123e4567-e89b-42d3-a456-426614174200";
const API = "**/api/desarrollo-seguro/v1/public-audit-v2";
const VIEWPORTS = [{ width: 390, height: 844 }, { width: 1440, height: 900 }] as const;
const SCHEMES = ["light", "dark"] as const;

/** Palabras (solo letras) que el navegador ha repartido en más de una línea dentro de `selector`. */
function splitWords(page: Page, selector: string): Promise<string[]> {
  return page.evaluate((query) => {
    const split: string[] = [];
    for (const root of document.querySelectorAll(query)) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (const match of (node.textContent ?? "").matchAll(/\p{L}+/gu)) {
          const range = document.createRange();
          range.setStart(node, match.index);
          range.setEnd(node, match.index + match[0].length);
          const lines = new Set([...range.getClientRects()].filter((r) => r.width > 1).map((r) => Math.round(r.top)));
          // El thead oculto visualmente en el modo apilado mide 1 px: no se ve.
          if (lines.size > 1 && !(node.parentElement?.closest("thead")?.getBoundingClientRect().width === 1)) split.push(match[0]);
        }
      }
    }
    return split;
  }, selector);
}

for (const { width, height } of VIEWPORTS) {
  for (const colorScheme of SCHEMES) {
    test(`informe sin desbordamiento ni palabras partidas (${width}, ${colorScheme})`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme, viewport: { width, height } });
      const page = await context.newPage();
      // Se sustituye el host en todo el informe para que siga siendo coherente y pase el parser del contrato.
      const report: unknown = JSON.parse(JSON.stringify(publicAuditReportV2Fixture("browser-state")).replaceAll("example.org", HOST));
      await page.route(`${API}/reports/${REPORT}`, (route) => route.fulfill({ json: report }));
      // El resumen y cada vista de tema, con sus plegables abiertos.
      const shotsDir = process.env.DS_E2E_SHOTS_DIR;
      for (const [view, proof] of [["", ".ds-fact__meta"], ["cookies", ".ds-responsive-table__table"], ["conexiones", ".ds-connection-groups"]] as const) {
        await page.goto(`/app/v2/?audit-report=${REPORT}&audit-host=${HOST}${view ? `&audit-view=${view}` : ""}`);
        await expect(page.locator(".ds-audit-report__columns:not([aria-busy])")).toBeVisible();
        await page.evaluate(async () => {
          document.querySelectorAll("details").forEach((details) => { details.open = true; });
          await document.fonts.ready;
        });
        await expect(page.locator(proof).first()).toBeVisible();

        expect.soft(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        expect.soft(await splitWords(page, ".ds-fact__meta")).toEqual([]);
        expect.soft(await splitWords(page, ".ds-responsive-table__table")).toEqual([]);
        // Ninguna tabla se sale de su columna.
        expect.soft(await page.evaluate(() => [...document.querySelectorAll(".ds-responsive-table__table")]
          .filter((table) => table.getBoundingClientRect().right > table.parentElement!.getBoundingClientRect().right + 0.5).length)).toBe(0);
        if (shotsDir) await page.screenshot({ path: `${shotsDir}/layout-${view || "resumen"}-${width}-${colorScheme}.png`, fullPage: true, animations: "disabled" });
      }
      await context.close();
    });
  }
}
