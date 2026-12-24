import { expect, test, type Locator } from "@playwright/test";

// Spec §4.3.1: los mensajes de error se leen en los dos temas. La API se simula con page.route.
const API = "**/api/desarrollo-seguro/v1/public-audit-v2";
const MIN_CONTRAST = 4.5;

/** Contraste WCAG del texto contra el fondo compuesto de sus antecesores. */
function contrast(locator: Locator): Promise<number> {
  return locator.evaluate((element) => {
    type Rgba = [number, number, number, number];
    const parse = (value: string): Rgba => {
      const [r = 0, g = 0, b = 0, a = 1] = (value.match(/[\d.]+/g) ?? []).map(Number);
      return [r, g, b, a];
    };
    const over = (top: Rgba, bottom: Rgba): Rgba => [
      top[0] * top[3] + bottom[0] * (1 - top[3]),
      top[1] * top[3] + bottom[1] * (1 - top[3]),
      top[2] * top[3] + bottom[2] * (1 - top[3]),
      1,
    ];
    const layers: Rgba[] = [];
    for (let node: Element | null = element; node !== null; node = node.parentElement) {
      layers.push(parse(getComputedStyle(node).backgroundColor));
    }
    const background = layers.reduceRight<Rgba>((below, layer) => over(layer, below), [255, 255, 255, 1]);
    const text = over(parse(getComputedStyle(element).color), background);
    const luminance = ([r, g, b]: Rgba): number => {
      const channel = (value: number): number => {
        const v = value / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const [high, low] = [luminance(text), luminance(background)].sort((a, b) => b - a) as [number, number];
    return (high + 0.05) / (low + 0.05);
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    test(`request and history errors are readable (${colorScheme}, ${width})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width, height });
      await page.route(`${API}/domains/example.org/analysis-requests`, (route) => route.fulfill({ status: 429, json: {} }));

      await page.goto("/app/v2/");
      // El oscuro es el valor de :root; solo el claro marca el atributo.
      await expect(page.locator("html[data-theme='light']")).toHaveCount(colorScheme === "light" ? 1 : 0);
      await page.getByLabel("Dominio a analizar").fill("example.org");
      await page.getByRole("button", { name: "Solicitar análisis" }).click();
      const requestError = page.getByRole("alert");
      await expect(requestError).toHaveText("Has hecho demasiadas solicitudes. Espera un momento.");
      expect(await contrast(requestError)).toBeGreaterThanOrEqual(MIN_CONTRAST);

      await page.goto("/app/v2/?view=history");
      await page.getByLabel("Dominio").fill("sin punto");
      await page.getByRole("button", { name: "Buscar informes" }).click();
      const historyError = page.getByRole("alert");
      await expect(historyError).toHaveText("Escribe un dominio público válido.");
      expect(await contrast(historyError)).toBeGreaterThanOrEqual(MIN_CONTRAST);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      await page.getByLabel("Dominio").fill("intranet.local");
      await page.getByRole("button", { name: "Buscar informes" }).click();
      await expect(historyError).toContainText("no se admiten nombres de host ni sufijos reservados");
      expect(await contrast(historyError)).toBeGreaterThanOrEqual(MIN_CONTRAST);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
      if (process.env.WB2_SHOTS !== undefined) {
        await page.screenshot({ path: `${process.env.WB2_SHOTS}/historial-error-${colorScheme}-${width}.png` });
        await page.goto("/app/v2/");
        await page.getByLabel("Dominio a analizar").fill("example.org");
        await page.getByRole("button", { name: "Solicitar análisis" }).click();
        await expect(page.getByRole("alert")).toBeVisible();
        await page.getByRole("alert").scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${process.env.WB2_SHOTS}/solicitud-error-${colorScheme}-${width}.png` });
      }
    });
  }
}
