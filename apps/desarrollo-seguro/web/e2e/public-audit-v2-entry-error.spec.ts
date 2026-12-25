import { expect, test } from "@playwright/test";

// El error de la entrada debe leerse en los dos temas (WCAG 1.4.3, texto normal: 4,5:1).
const MIN_CONTRAST = 4.5;

for (const colorScheme of ["light", "dark"] as const) {
  test(`el error de la entrada se lee en tema ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/app/v2/");
    await page.getByLabel("Dominio a analizar").fill("miweb");
    await page.getByRole("button", { name: "Auditar" }).click();

    const alerts = page.getByRole("alert");
    await expect(alerts).toHaveCount(1);
    for (const alertLocator of await alerts.all()) {
    const ratio = await alertLocator.evaluate((alert) => {
      type Color = [number, number, number, number];
      const parse = (value: string): Color => {
        const [r = 0, g = 0, b = 0, a = 1] = (value.match(/[\d.]+/gu) ?? []).map(Number);
        return [r, g, b, a];
      };
      const over = (top: Color, base: Color): Color =>
        [0, 1, 2].map((i) => top[i]! * top[3] + base[i]! * (1 - top[3])).concat(1) as Color;
      const chain: Element[] = [];
      for (let node: Element | null = alert; node !== null; node = node.parentElement) chain.unshift(node);
      const background = chain.reduce<Color>((base, node) => over(parse(getComputedStyle(node).backgroundColor), base), [255, 255, 255, 1]);
      const luminance = (color: Color): number => {
        const [r, g, b] = color.slice(0, 3).map((channel) => {
          const c = channel / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const [light, dark] = [luminance(over(parse(getComputedStyle(alert).color), background)), luminance(background)].sort((a, b) => b - a);
      return (light! + 0.05) / (dark! + 0.05);
    });

    expect(ratio).toBeGreaterThanOrEqual(MIN_CONTRAST);
    }
  });
}
