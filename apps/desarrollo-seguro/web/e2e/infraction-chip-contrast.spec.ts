import { expect, test, type Locator, type Page } from "@playwright/test";
import { PUBLIC_REPORT, REPORT_ID } from "../src/public-scan-portal/public-scan-portal.fixtures.js";
import { E2E_ORIGIN } from "./support/e2e-origin.js";
import { HOME_URL, serveStaticHome } from "./support/static-home.js";
import { textContrasts } from "./support/text-contrast.js";

// D7: el rojo de infracción se conserva en borde y relleno; en claro solo el texto del chip pasa a #8a1d0e (AA).
// DS_E2E_SHOTS_DIR (opcional) guarda capturas fuera del repositorio.
const MIN_CONTRAST = 4.5;
const INK = { light: "rgb(138, 29, 14)", dark: "rgb(255, 185, 174)" } as const;
/** Borde y relleno de cada familia de chip, iguales en ambos temas. */
const LEGAL_CHIP = { border: "rgba(255, 106, 85, 0.4)", fill: "rgba(255, 106, 85, 0.07)" };
const STATUS_CHIP = { border: "rgba(255, 106, 85, 0.5)", fill: "rgba(255, 106, 85, 0.12)" };

const legalFinding = {
  ruleId: "lssi-cookie-no-prior-consent-v1", ruleVersion: "1.0.0", status: "accredited",
  title: "Cookie analítica antes del consentimiento", description: "La evidencia cumple la regla jurídica configurada.",
  jurisdiction: "ES",
  articles: ["22.2", "38.4.g", "39.1.c", "43.1"].map((article) => ({ law: "LSSI", article, url: "https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758" })),
  infringementClass: "minor", sanction: { type: "statutory_maximum", currency: "EUR", maximum: 30000 },
  authority: "Agencia Española de Protección de Datos",
  evidence: [{
    flow: "initial", phase: "before_choice", capturedAtMs: 1000, cookieName: "_ga", cookieDomain: "example.com",
    provider: "Google Analytics", purpose: "Identificador de cliente para analítica.",
    attributionRuleId: "google-analytics-cookie-ga-v1", correlatedRequestHosts: ["www.googletagmanager.com"],
  }],
  evidenceComplete: true,
};

const infringingReport = {
  ...PUBLIC_REPORT,
  verdict: "fail",
  globalAssessment: { ...PUBLIC_REPORT.globalAssessment, policyVersion: "mvp-global-v3", status: "scored", score: 0, legalViolationAccredited: true },
  ethicsAssessment: {
    ...PUBLIC_REPORT.ethicsAssessment,
    score: 0,
    criteria: PUBLIC_REPORT.ethicsAssessment.criteria.map((criterion) =>
      criterion.id === "dns-integrity" ? { ...criterion, status: "fail" } : criterion),
  },
  legalCookieFindings: [legalFinding],
  checks: PUBLIC_REPORT.checks.map((check) => ({ ...check, status: "fail" })),
};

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

    test(`chips de infracción legibles en /app/ (${width}, ${theme})`, async ({ browser }) => {
      const page = await open(browser);
      await page.route(`**/api/desarrollo-seguro/v1/reports/${REPORT_ID}`, (route) => route.fulfill({ json: infringingReport }));
      await page.route("**/domains/example.com/history", (route) => route.fulfill({ json: [] }));
      await page.goto(`/app/?report=${REPORT_ID}`);

      const legalChips = page.locator(".ds-portal__legal-chip");
      await expect(legalChips).toHaveCount(2);
      await expect(legalChips).toHaveText(["Observación técnica", "Observación técnica"]);
      await expect(page.locator("body")).not.toContainText(/multa|30\.000|€|38\.4\.g|infracción leve/iu);
      for (const [index, chip] of (await legalChips.all()).entries()) {
        await expectChip(chip, theme, LEGAL_CHIP, `portal sello legal ${index} ${width} ${theme}`);
      }
      await expectChip(page.locator(".ds-portal__category-evidence li[data-status='fail'] strong").first(), theme, STATUS_CHIP, `portal ficha ${width} ${theme}`);
      await shoot(page, `chips-portal-${width}-${theme}`);

      await page.locator(".ds-portal__category-more[data-category-id='security']").click();
      const modal = page.locator(".ds-portal__category-modal");
      await expectChip(modal.locator(".ds-portal__ethics-criteria li[data-status='fail'] > span").first(), theme, STATUS_CHIP, `portal detalle ${width} ${theme}`);
      await modal.locator("summary", { hasText: "Ver evidencias técnicas" }).click();
      await expectChip(modal.locator(".ds-portal__checks li[data-status='fail'] div span").first(), theme, STATUS_CHIP, `portal evidencia ${width} ${theme}`);
      await shoot(page, `chips-portal-detalle-${width}-${theme}`);
      await page.context().close();
    });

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
