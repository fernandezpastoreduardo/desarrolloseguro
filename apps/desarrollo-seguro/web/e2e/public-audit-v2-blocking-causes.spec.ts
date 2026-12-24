import { expect, test } from "@playwright/test";
import { BLOCKING_CAUSE_PLAIN, BLOCKING_OBSERVATION_COPY } from "../src/public-audit-v2/copy/blocking-observation-copy.js";
import { reportWithBlockingCauses } from "../src/public-audit-v2/report/blocks/blocking-observations-fixtures.js";
import { E2E_HOST } from "./support/e2e-origin.js";
import { prepareReportShotsPage } from "./support/report-shots.js";

// P-5: «Nota no disponible» lista las observaciones esenciales no completadas. La API se simula con page.route.
const HOST = "example.org";
const REPORT = "123e4567-e89b-42d3-a456-426614174200";
const API = "**/api/desarrollo-seguro/v1/public-audit-v2";
const VIEWPORTS = [{ name: "movil", width: 390, height: 844 }, { name: "escritorio", width: 1440, height: 900 }] as const;

for (const { name, width, height } of VIEWPORTS) {
  test(`nota no disponible con consentimiento y cabeceras (${name})`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    const hosts = new Set<string>();
    page.on("request", (request) => hosts.add(new URL(request.url()).host));
    const shotsDir = process.env.DS_E2E_SHOTS_DIR;
    if (shotsDir) await prepareReportShotsPage(page);
    const report = reportWithBlockingCauses({
      gaps: [{ controlId: "DS-CONSENT-01", stage: "consent", causeCode: "consent_browser_navigation_blocked" }],
      headersCause: "headers_redirect_path_not_observed",
    });
    await page.route(`${API}/reports/${REPORT}`, (route) => route.fulfill({ json: report }));
    await page.goto(`/app/v2/?audit-report=${REPORT}&audit-host=${HOST}`);
    await expect(page.getByRole("heading", { level: 2, name: "Nota no disponible con la evidencia actual" })).toBeVisible();
    const list = page.getByRole("list", { name: BLOCKING_OBSERVATION_COPY.listLabel });
    await expect(list.getByRole("listitem")).toHaveCount(2);
    await expect(list).toContainText(BLOCKING_CAUSE_PLAIN.consent_browser_navigation_blocked!);
    await expect(list).toContainText(BLOCKING_CAUSE_PLAIN.headers_redirect_path_not_observed!);
    expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
    if (shotsDir) await page.locator(".ds-verdict").screenshot({ path: `${shotsDir}/nota-no-disponible-causas-${name}.png` });
    expect([...hosts]).toEqual([E2E_HOST]);
    await context.close();
  });
}
