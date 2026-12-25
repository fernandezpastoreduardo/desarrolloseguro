import { expect, test } from "@playwright/test";
import { PUBLIC_REPORT, REPORT_ID } from "../src/public-scan-portal/public-scan-portal.fixtures.js";
import { E2E_ORIGIN } from "./support/e2e-origin.js";

// Dictamen 41, p.3: la frase aprobada para una comprobación superada es larga; no puede desbordar la página ni
// estrujar el nombre de la comprobación.
const OK = "Configuración observada: correcta para esta comprobación.";

for (const width of [320, 390]) {
  test(`la comprobación superada cabe en la ficha y en el detalle (${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.context().addCookies([{ name: "ds-first-entry-notice-dismissed", value: "1", url: `${E2E_ORIGIN}/`, sameSite: "Lax" }]);
    await page.route("**/api/desarrollo-seguro/v1/**", (route) => route.fulfill({ json: PUBLIC_REPORT }));
    await page.goto(`/app/?report=${REPORT_ID}`);
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

    const row = page.locator('.ds-portal__category-evidence li[data-status="pass"]').first();
    await expect(row.locator("strong")).toHaveText(OK);
    expect((await row.locator("span").last().boundingBox())?.width ?? 0).toBeGreaterThan(160);
    expect(await overflow()).toBe(0);

    await page.locator(".ds-portal__report-category", { has: page.locator('li[data-status="pass"]') }).first()
      .getByRole("button", { name: "Ver detalle" }).click();
    const item = page.getByRole("dialog").locator('.ds-portal__ethics-criteria li[data-status="pass"]').first();
    await expect(item.locator("> span")).toHaveText(OK);
    expect((await item.locator("> div").boundingBox())?.width ?? 0).toBeGreaterThan(160);
    expect(await overflow()).toBe(0);
  });
}
