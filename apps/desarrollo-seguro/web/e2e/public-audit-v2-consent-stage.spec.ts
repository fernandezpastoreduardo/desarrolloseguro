import { expect, test, type Page } from "@playwright/test";
import { CONSENT_STAGE_INDETERMINATE_COMMON, CONSENT_STAGE_MOTIVE_COPY } from "../src/public-audit-v2/copy/consent-stage-copy.js";
import { reportForConsentMotive } from "../src/public-audit-v2/report/blocks/consent-journey-stage-fixtures.js";
import { E2E_HOST } from "./support/e2e-origin.js";
import { prepareReportShotsPage } from "./support/report-shots.js";

// T6-2: etapa de consentimiento como cabecera de «Qué pasó antes y después de elegir». La API se simula con page.route;
// solo se admiten peticiones al host local. DS_E2E_SHOTS_DIR (opcional) guarda capturas del bloque fuera del repositorio.
const HOST = "example.org";
const REPORT = "123e4567-e89b-42d3-a456-426614174200";
const API = "**/api/desarrollo-seguro/v1/public-audit-v2";
const VIEWPORTS = [{ name: "movil", width: 390, height: 844 }, { name: "escritorio", width: 1440, height: 900 }] as const;
const SCHEMES = ["light", "dark"] as const;
const LIST_NAME = "Cuatro fases del consentimiento";

const CASES = [
  {
    id: "no-aplica",
    motive: "no_unexempt_cookies_two_loads",
    expectations: async (page: Page) => {
      await expect(page.locator(".ds-consent-stage .ds-report-chip")).toHaveText("No aplica");
      await expect(page.getByText(CONSENT_STAGE_MOTIVE_COPY.no_unexempt_cookies_two_loads.paragraphs[0]!)).toBeVisible();
      await expect(page.getByRole("list", { name: LIST_NAME })).toHaveCount(0);
    },
  },
  {
    id: "no-concluyente",
    motive: "loads_discordant",
    expectations: async (page: Page) => {
      await expect(page.locator(".ds-consent-stage .ds-report-chip")).toHaveText("No concluyente");
      await expect(page.getByText(CONSENT_STAGE_INDETERMINATE_COMMON)).toBeVisible();
      await expect(page.getByText(CONSENT_STAGE_MOTIVE_COPY.loads_discordant.paragraphs[0]!)).toBeVisible();
      await expect(page.getByRole("list", { name: LIST_NAME })).toBeVisible();
    },
  },
  {
    id: "evaluada",
    motive: "unexempt_cookies_normal_flow",
    expectations: async (page: Page) => {
      await expect(page.locator(".ds-consent-stage .ds-report-chip")).toHaveText("Evaluada");
      for (const paragraph of CONSENT_STAGE_MOTIVE_COPY.unexempt_cookies_normal_flow.paragraphs) await expect(page.getByText(paragraph)).toBeVisible();
      await expect(page.getByRole("list", { name: LIST_NAME })).toBeVisible();
    },
  },
] as const;

for (const item of CASES) {
  for (const { name, width, height } of VIEWPORTS) {
    for (const colorScheme of SCHEMES) {
      test(`etapa de consentimiento «${item.id}» (${name}, ${colorScheme})`, async ({ browser }) => {
        const context = await browser.newContext({ colorScheme, viewport: { width, height } });
        const page = await context.newPage();
        const hosts = new Set<string>();
        page.on("request", (request) => hosts.add(new URL(request.url()).host));
        const shotsDir = process.env.DS_E2E_SHOTS_DIR;
        if (shotsDir) await prepareReportShotsPage(page);
        await page.route(`${API}/reports/${REPORT}`, (route) => route.fulfill({ json: reportForConsentMotive(item.motive) }));
        await page.goto(`/app/v2/?audit-report=${REPORT}&audit-host=${HOST}&audit-view=cookies`);
        await expect(page.getByRole("heading", { level: 1, name: "Cookies y aviso" })).toBeVisible();
        await item.expectations(page);
        await expect(page.locator(".ds-consent-stage details.ds-report-tech")).toHaveCount(0);
        expect(await page.locator("a[href^='#']").count()).toBe(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
        if (shotsDir) await page.locator("#consent-journey").screenshot({ path: `${shotsDir}/consent-stage-${item.id}-${name}-${colorScheme}.png` });
        expect([...hosts]).toEqual([E2E_HOST]);
        await context.close();
      });
    }
  }
}
