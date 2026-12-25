import { expect, test } from "@playwright/test";
import {
  NO_NOTICE_INCONCLUSIVE_TEXT,
  NO_NOTICE_QUALIFIED_NOTE,
  NO_NOTICE_SPECIFIC_DISCLAIMER,
} from "../src/public-audit-v2/copy/no-notice-copy.js";
import { E2E_HOST } from "./support/e2e-origin.js";

// T5: hallazgo de ausencia de aviso con cookies no exentas y regla A sola (sin nota «No concluyente»), montados aislados con un informe
// de fixture. Solo se admiten peticiones al host local. DS_E2E_SHOTS_DIR (opcional) guarda capturas fuera del repositorio.
const HARNESS = "/app/e2e/harness/legal-findings-no-notice.html";
const VIEWPORTS = [{ name: "movil", width: 390, height: 844 }, { name: "escritorio", width: 1440, height: 900 }] as const;
const SCHEMES = ["light", "dark"] as const;
const TITLE = "Instalación de cookies no exentas sin mecanismo visible de consentimiento";

for (const item of ["accredited", "inconclusive"] as const) {
  for (const { name, width, height } of VIEWPORTS) {
    for (const colorScheme of SCHEMES) {
      test(`ausencia de aviso «${item}» (${name}, ${colorScheme})`, async ({ browser }) => {
        const context = await browser.newContext({ colorScheme, viewport: { width, height } });
        const page = await context.newPage();
        const hosts = new Set<string>();
        page.on("request", (request) => hosts.add(new URL(request.url()).host));
        await page.goto(`${HARNESS}?case=${item}`);
        const legal = page.getByRole("region", { name: "Hallazgos jurídicos acreditados según los criterios de DesarrolloSeguro" });
        await expect(legal).toBeVisible();
        if (item === "accredited") {
          await expect(legal.getByRole("article", { name: new RegExp(TITLE, "u") })).toBeVisible();
          await expect(legal.getByText(NO_NOTICE_QUALIFIED_NOTE)).toBeVisible();
          for (const paragraph of NO_NOTICE_SPECIFIC_DISCLAIMER) await expect(legal.getByText(paragraph)).toHaveCount(0);
          await expect(legal.getByText(NO_NOTICE_INCONCLUSIVE_TEXT)).toHaveCount(0);
        } else {
          // R10 oculta hasta T8: la regla A sola no muestra la nota «No concluyente».
          await expect(legal.getByText(NO_NOTICE_INCONCLUSIVE_TEXT)).toHaveCount(0);
          await expect(legal.getByText("No concluyente")).toHaveCount(0);
          await expect(legal.getByText(TITLE)).toHaveCount(0);
        }
        await expect(legal.locator("details")).toHaveCount(0);
        expect(await page.locator("a[href]").count()).toBe(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
        const shotsDir = process.env.DS_E2E_SHOTS_DIR;
        if (shotsDir) await legal.screenshot({ path: `${shotsDir}/ausencia-${item}-${width}-${colorScheme}.png`, animations: "disabled" });
        expect([...hosts]).toEqual([E2E_HOST]);
        await context.close();
      });
    }
  }
}
