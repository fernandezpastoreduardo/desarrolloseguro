import { expect, test } from "@playwright/test";
import { E2E_ORIGIN } from "./support/e2e-origin.js";
import { serveStaticHome } from "./support/static-home.js";

const COMPANIES_URL = `${E2E_ORIGIN}/desarrollo-seguro/para-empresas.html`;

for (const width of [390, 1440]) {
  test(`the company steps fill their row without overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await serveStaticHome(page);
    await page.goto(COMPANIES_URL);

    const layout = await page.locator(".content-steps").evaluate((list) => ({
      listRight: list.getBoundingClientRect().right,
      lastStepRight: list.lastElementChild!.getBoundingClientRect().right,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));

    expect(Math.abs(layout.listRight - layout.lastStepRight)).toBeLessThanOrEqual(1);
    expect(layout.scrollWidth).toBe(layout.innerWidth);
  });
}
