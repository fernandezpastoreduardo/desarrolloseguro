import { expect, test, type Page } from "@playwright/test";
import { NO_SCORE_COVERAGE_TEXT, PROVISIONAL_NOTE_TEXT } from "@desarrolloseguro/core/public-audit-rubric-v4-copy";
import { reportWithScoreV4 } from "../src/public-audit-v2/report/blocks/verdict-score-v4-fixtures.js";
import { SCORE_V3_COPY, scoringCoverageSentence } from "../src/public-audit-v2/copy/score-v3-copy.js";
import { E2E_HOST } from "./support/e2e-origin.js";

// DIC40D: veredicto con el bloque scoreV4 (nota parcial, bandera apagada por defecto). La API se simula con page.route;
// solo se admiten peticiones al host local. Los ejemplos son fixtures sintéticos: no hay laboratorio contra dominios reales.
const HOST = "example.org";
const REPORT = "123e4567-e89b-42d3-a456-426614174200";
const API = "**/api/desarrollo-seguro/v1/public-audit-v2";
const VIEWPORTS = [{ name: "movil", width: 390, height: 844 }, { name: "escritorio", width: 1440, height: 900 }] as const;

const PARTIAL_DIMENSIONS = {
  privacy: { status: "scored", score: 80 },
  legal: { status: "not_evaluated" },
  performance: { status: "scored", score: 60 },
  security: { status: "scored", score: 80 },
} as const;

const CASES = [
  {
    id: "cifra-completa",
    report: () => reportWithScoreV4({ score: 78 }),
    expectations: async (page: Page) => {
      await expect(page.locator(".ds-verdict__score-chips")).toContainText(scoringCoverageSentence(4, 4));
      await expect(page.locator(".ds-verdict__score-chips")).not.toContainText(SCORE_V3_COPY.provisionalLabel);
      await expect(page.getByText(PROVISIONAL_NOTE_TEXT)).toHaveCount(0);
      await expect(page.getByText(NO_SCORE_COVERAGE_TEXT)).toHaveCount(0);
    },
  },
  {
    id: "provisional-con-cobertura",
    report: () => reportWithScoreV4({
      score: 77, provisional: true, resolvedChecks: 3, totalChecks: 4, coverage: 65, dimensions: PARTIAL_DIMENSIONS,
    }, "incomplete"),
    expectations: async (page: Page) => {
      await expect(page.locator(".ds-verdict__score-chips")).toContainText(SCORE_V3_COPY.provisionalLabel);
      await expect(page.locator(".ds-verdict__score-chips")).toContainText(scoringCoverageSentence(3, 4));
      await expect(page.getByText(PROVISIONAL_NOTE_TEXT)).toBeVisible();
      // P5: con bloque V4 la cifra se muestra también con observación incompleta.
      await expect(page.getByText(NO_SCORE_COVERAGE_TEXT)).toHaveCount(0);
    },
  },
  {
    // DIC40D (N de M): «No aplica» sale de N y de M; legal no aplicable con el resto puntuado da 3 de 3 sin provisionalidad.
    id: "no-aplica-3-de-3",
    report: () => reportWithScoreV4({
      score: 77, provisional: false, resolvedChecks: 3, totalChecks: 3, coverage: 100,
      dimensions: { privacy: { status: "scored", score: 80 }, legal: { status: "not_applicable" }, performance: { status: "scored", score: 60 }, security: { status: "scored", score: 80 } },
    }),
    expectations: async (page: Page) => {
      await expect(page.locator(".ds-verdict__score-chips")).toContainText(scoringCoverageSentence(3, 3));
      await expect(page.locator(".ds-verdict__score-chips")).not.toContainText(SCORE_V3_COPY.provisionalLabel);
      await expect(page.getByText(PROVISIONAL_NOTE_TEXT)).toHaveCount(0);
    },
  },
  {
    // DIC40D (M = 0): ninguna dimensión ponderada aplicable; no hay cifra ni provisionalidad, solo el literal.
    id: "sin-dimensiones-aplicables",
    report: () => reportWithScoreV4({
      score: null,
      unavailableReason: "coverage_below_minimum",
      coverage: 0,
      resolvedChecks: 0,
      totalChecks: 0,
      provisional: false,
      dimensions: { privacy: { status: "not_applicable" }, legal: { status: "not_applicable" }, performance: { status: "not_applicable" }, security: { status: "not_applicable" } },
    }),
    expectations: async (page: Page) => {
      await expect(page.getByText(NO_SCORE_COVERAGE_TEXT)).toBeVisible();
      await expect(page.locator(".ds-verdict__score-chips")).not.toContainText(SCORE_V3_COPY.provisionalLabel);
    },
  },
  {
    id: "sin-cifra-cobertura-minima",
    report: () => reportWithScoreV4({
      score: null,
      unavailableReason: "coverage_below_minimum",
      coverage: 35,
      resolvedChecks: 1,
      totalChecks: 4,
      provisional: false,
      dimensions: { privacy: { status: "scored", score: 80 }, legal: { status: "not_evaluated" }, performance: { status: "not_evaluated" }, security: { status: "not_evaluated" } },
    }),
    expectations: async (page: Page) => {
      await expect(page.getByText(NO_SCORE_COVERAGE_TEXT)).toBeVisible();
      await expect(page.locator(".ds-verdict__score-chips")).not.toContainText(SCORE_V3_COPY.provisionalLabel);
    },
  },
] as const;

for (const item of CASES) {
  for (const { name, width, height } of VIEWPORTS) {
    test(`veredicto V4 «${item.id}» (${name})`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width, height } });
      const page = await context.newPage();
      const hosts = new Set<string>();
      page.on("request", (request) => hosts.add(new URL(request.url()).host));
      await page.route(`${API}/reports/${REPORT}`, (route) => route.fulfill({ json: item.report() }));
      await page.goto(`/app/v2/?audit-report=${REPORT}&audit-host=${HOST}`);
      await expect(page.getByRole("heading", { level: 1, name: HOST })).toBeVisible();
      await item.expectations(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
      expect([...hosts]).toEqual([E2E_HOST]);
      await context.close();
    });
  }
}
