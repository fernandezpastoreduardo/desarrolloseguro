import { expect, test } from "@playwright/test";

// La sombra de la tarjeta de búsqueda sobresale 8 px por debajo de ella.
const SEARCH_SHADOW = 8;

for (const width of [320, 340, 375, 390, 768, 1440]) {
  test(`the hero footnote stays readable below the search card at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("./");
    const footnote = page.locator(".ds-portal__hero-footnote span").last();
    await expect(footnote).toHaveText("Consulta el informe de un dominio o solicita un análisis nuevo.");

    const text = (await footnote.boundingBox())!;
    const search = (await page.locator(".ds-portal__search").boundingBox())!;
    const covered = text.x < search.x + search.width && text.x + text.width > search.x &&
      text.y < search.y + search.height + SEARCH_SHADOW && text.y + text.height > search.y;

    expect(covered).toBe(false);
    const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
    expect(widths.scroll).toBe(widths.inner);
  });
}
