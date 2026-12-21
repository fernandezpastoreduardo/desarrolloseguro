import { expect, test } from "@playwright/test";
import { E2E_ORIGIN } from "./support/e2e-origin.js";

// La cabecera compartida mide igual en /app/ y /app/v2/: el CTA ocupa su control de 44px
// y el isotipo llena la altura interior del header (66px de caja con borde de 1px).
const VIEWS = ["/app/", "/app/v2/"];

test.beforeEach(async ({ page }) => {
  await page.context().addCookies([{
    name: "ds-first-entry-notice-dismissed",
    value: "1",
    url: `${E2E_ORIGIN}/`,
    sameSite: "Lax",
  }]);
});

for (const view of VIEWS) {
  test(`the header CTA measures 44px on desktop in ${view}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(view);
    const cta = page.locator(".ds-public-shell-header__cta");
    await expect(cta).toBeVisible();
    const box = await cta.boundingBox();
    expect(box?.height).toBe(44);
    const header = await page.locator(".ds-public-shell-header").boundingBox();
    const isotype = await page.locator(".ds-public-shell-header .ds-public-shell-brand__isotype").boundingBox();
    expect(header?.height).toBe(66);
    expect(isotype?.height).toBe(64);
  });

  test(`the mobile layout in ${view} does not overflow horizontally`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(view);
    await expect(page.locator(".ds-public-shell-header")).toBeVisible();
    const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
    expect(widths.scroll).toBe(widths.inner);
  });
}
