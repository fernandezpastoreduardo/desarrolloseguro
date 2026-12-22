import { expect, test, type Page } from "@playwright/test";
import { legalCapReportWithScoreV3 } from "../src/public-audit-v2/report/blocks/verdict-legal-cap-fixtures.js";
import { technicalCapReportWithScoreV3 } from "../src/public-audit-v2/report/blocks/verdict-technical-cap-fixtures.js";
import { publicAuditReportV2Fixture } from "../src/public-audit-v2/report/public-audit-report-test-fixture.js";
import { SCORE_V3_COPY, scoreCapSentence, scoreCoverageSentence } from "../src/public-audit-v2/copy/score-v3-copy.js";
import { E2E_HOST } from "./support/e2e-origin.js";

// T6-1, T6-1c y T6-1d: veredicto con la nota V3. La API se simula con page.route; solo se admiten peticiones al host local.
// DS_E2E_SHOTS_DIR (opcional) guarda capturas del veredicto fuera del repositorio.
const HOST = "example.org";
const ISOTYPE_PATH = new URL("../../../../desarrollo-seguro/assets/desarrollo-seguro-isotype-v1.svg", import.meta.url).pathname;
const REPORT = "123e4567-e89b-42d3-a456-426614174200";
const API = "**/api/desarrollo-seguro/v1/public-audit-v2";
const VIEWPORTS = [{ name: "movil", width: 390, height: 844 }, { name: "escritorio", width: 1440, height: 900 }] as const;
const SCHEMES = ["light", "dark"] as const;

const CASES = [
  {
    id: "provisional-tope-39",
    report: () => legalCapReportWithScoreV3(),
    expectations: async (page: Page) => {
      await expect(page.locator(".ds-verdict__score-chips")).toHaveText(`${SCORE_V3_COPY.provisionalLabel}${scoreCoverageSentence(17, 20)}`);
      await expect(page.getByRole("button", { name: SCORE_V3_COPY.capFindingLink })).toBeVisible();
      await expect(page.getByText(SCORE_V3_COPY.provisionalShort)).toBeVisible();
      await expect(page.getByText(scoreCapSentence(39))).toBeVisible();
      await expect(page.locator(".ds-verdict details.ds-report-tech")).not.toHaveAttribute("open", "");
    },
  },
  {
    id: "tras-pulsar-hallazgo",
    report: () => legalCapReportWithScoreV3(),
    expectations: async (page: Page) => {
      await page.getByRole("button", { name: SCORE_V3_COPY.capFindingLink }).click();
      const title = page.locator("h3[id^='legal-finding-']");
      await expect(title).toBeFocused();
      await expect(title).toBeInViewport();
      expect(new URL(page.url()).hash).toBe("");
    },
    shot: true,
  },
  {
    id: "tras-pulsar-hallazgo-tecnico",
    report: () => technicalCapReportWithScoreV3(),
    expectations: async (page: Page) => {
      const title = page.locator("h3[id^='technical-finding-']");
      await expect(title).toBeHidden();
      await page.getByRole("button", { name: SCORE_V3_COPY.capFindingLink }).click();
      await expect(title).toBeVisible();
      await expect(title).toBeFocused();
      await expect(title).toBeInViewport();
      await expect(page.locator("details.ds-report-tech").filter({ has: title })).toHaveAttribute("open", "");
      expect(new URL(page.url()).hash).toBe("");
    },
    shot: true,
  },
  {
    id: "metodologia-anterior",
    report: () => publicAuditReportV2Fixture("complete"),
    expectations: async (page: Page) => {
      await expect(page.locator(".ds-verdict__score-chips")).toHaveText(SCORE_V3_COPY.previousMethodologyLabel);
      await expect(page.getByText(SCORE_V3_COPY.previousMethodologyText)).toBeVisible();
    },
  },
] as const;

for (const item of CASES) {
  for (const { name, width, height } of VIEWPORTS) {
    for (const colorScheme of SCHEMES) {
      test(`veredicto «${item.id}» (${name}, ${colorScheme})`, async ({ browser }) => {
        const context = await browser.newContext({ colorScheme, viewport: { width, height } });
        const page = await context.newPage();
        const hosts = new Set<string>();
        page.on("request", (request) => hosts.add(new URL(request.url()).host));
        const shotsDir = process.env.DS_E2E_SHOTS_DIR;
        if (shotsDir) {
          // Solo para capturas: vite en desarrollo no sirve los assets estáticos del sitio (logo) y la pradera fija
          // (`.meadow`, decorativa) se repite en las capturas de página completa.
          await page.route("**/desarrollo-seguro/assets/desarrollo-seguro-isotype-v1.svg", (route) => route.fulfill({ path: ISOTYPE_PATH }));
          await page.addInitScript(() => {
            document.addEventListener("DOMContentLoaded", () => {
              const style = document.createElement("style");
              style.textContent = ".meadow { display: none !important; }";
              document.head.append(style);
            });
          });
        }
        await page.route(`${API}/reports/${REPORT}`, (route) => route.fulfill({ json: item.report() }));
        await page.goto(`/app/v2/?audit-report=${REPORT}&audit-host=${HOST}`);
        await expect(page.getByRole("heading", { level: 1, name: HOST })).toBeVisible();
        await item.expectations(page);
        expect(await page.locator("a[href^='#']").count()).toBe(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
        const dir = shotsDir;
        if (dir) {
          const path = `${dir}/verdict-${item.id}-${name}-${colorScheme}.png`;
          if ("shot" in item) await page.screenshot({ path, animations: "disabled" });
          else await page.locator(".ds-verdict").screenshot({ path });
        }
        expect([...hosts]).toEqual([E2E_HOST]);
        await context.close();
      });
    }
  }
}
