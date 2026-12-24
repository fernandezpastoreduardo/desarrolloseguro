import { expect, test, type Locator, type Page } from "@playwright/test";
import { E2E_ORIGIN } from "./support/e2e-origin.js";
import { HOME_URL, serveStaticHome } from "./support/static-home.js";
import { textContrasts } from "./support/text-contrast.js";

// D7: el rojo de infracción se conserva en borde y relleno; en claro solo el texto del chip pasa a #8a1d0e (AA).
// /app/ (V1) queda fuera por decisión del usuario (2026-12-24): sus chips conservan el texto claro de D7.
// DS_E2E_SHOTS_DIR (opcional) guarda capturas fuera del repositorio.
const MIN_CONTRAST = 4.5;
const INK = { light: "rgb(138, 29, 14)", dark: "rgb(255, 185, 174)" } as const;
/** Borde y relleno del chip, iguales en ambos temas. */
const LEGAL_CHIP = { border: "rgba(255, 106, 85, 0.4)", fill: "rgba(255, 106, 85, 0.07)" };

type Theme = keyof typeof INK;

async function expectChip(chip: Locator, theme: Theme, surface: typeof LEGAL_CHIP, name: string): Promise<void> {
  await expect(chip).toBeVisible();
  const [contrast] = await textContrasts(chip);
  console.log(`${name}: ${contrast!.ratio}`);
  await expect.soft(chip).toHaveCSS("color", INK[theme]);
  await expect.soft(chip).toHaveCSS("border-top-color", surface.border);
  await expect.soft(chip).toHaveCSS("background-color", surface.fill);
  expect.soft(contrast!.ratio, name).toBeGreaterThanOrEqual(MIN_CONTRAST);
}

async function shoot(page: Page, name: string): Promise<void> {
  const shotsDir = process.env.DS_E2E_SHOTS_DIR;
  if (shotsDir) await page.screenshot({ path: `${shotsDir}/${name}.png`, animations: "disabled", fullPage: true });
}

for (const width of [390, 1440]) {
  for (const theme of ["light", "dark"] as const) {
    const open = async (browser: import("@playwright/test").Browser): Promise<Page> => {
      const context = await browser.newContext({ colorScheme: theme, viewport: { width, height: 900 } });
      await context.addCookies([{ name: "ds-first-entry-notice-dismissed", value: "1", url: `${E2E_ORIGIN}/`, sameSite: "Lax" }]);
      return context.newPage();
    };

    test(`chips de infracción legibles en la home estática (${width}, ${theme})`, async ({ browser }) => {
      const page = await open(browser);
      await serveStaticHome(page);
      await page.goto(HOME_URL);
      const chips = page.locator(".home-lens__chip--danger");
      await expect(chips).toHaveCount(5);
      await chips.first().scrollIntoViewIfNeeded();
      for (const [index, chip] of (await chips.all()).entries()) {
        await expectChip(chip, theme, LEGAL_CHIP, `home chip ${index} ${width} ${theme}`);
      }
      await shoot(page, `chips-home-${width}-${theme}`);
      await page.context().close();
    });

    test(`chips de infracción legibles en el informe V2 (${width}, ${theme})`, async ({ browser }) => {
      const page = await open(browser);
      // El fixture público no admite un hallazgo legal con su cadena: el chip «acreditado» se comprueba en su arnés.
      await page.goto("/app/e2e/harness/legal-findings-no-notice.html?case=accredited");
      await expectChip(page.locator(".ds-report-chip--fail").first(), theme, LEGAL_CHIP, `informe incumplimiento ${width} ${theme}`);
      await shoot(page, `chips-informe-${width}-${theme}`);
      await page.context().close();
    });
  }
}
