import { expect, test } from "@playwright/test";
import { reportWithScoreV3 } from "../src/public-audit-v2/report/blocks/verdict-score-v3-fixtures.js";
import { E2E_ORIGIN } from "./support/e2e-origin.js";

// Informe V2 en el móvil (public-audit-v2-report-ui.md): la hierba no tapa el texto, los enlaces se pueden tocar
// y la unidad de los anillos se lee. La API se simula con page.route.
const REPORT = "123e4567-e89b-42d3-a456-426614174200";
const API = `**/api/desarrollo-seguro/v1/public-audit-v2/reports/${REPORT}`;

for (const width of [375, 1280]) {
  test(`informe: hierba al final, enlaces tocables y unidades legibles (${width})`, async ({ browser }) => {
    const context = await browser.newContext({ baseURL: `${E2E_ORIGIN}/app/`, viewport: { width, height: 812 } });
    const page = await context.newPage();
    await page.route(API, (route) => route.fulfill({ json: {
      ...reportWithScoreV3({ score: 70 }),
      securityDimension: { policyVersion: "public-audit-security-dimension-v1", evaluation: "scored", score: 95, measured: 6, applicable: 6 },
    } }));
    await page.goto(`/app/v2/?audit-report=${REPORT}&audit-host=example.org`);
    await expect(page.getByRole("heading", { level: 1, name: "example.org" })).toBeVisible();
    await expect(page.locator(".ds-audit-report__columns:not([aria-busy])")).toBeVisible();

    // El aviso de alcance va arriba, justo bajo el título de la nota.
    await expect(page.locator(".ds-verdict__text > h2 + p")).toHaveText("Solo se ha analizado la página de inicio.");

    await expect(page.locator(".meadow")).toHaveCSS("position", "relative");
    await expect(page.locator("body")).toHaveCSS("padding-bottom", "0px");

    const links = page.locator(".ds-audit-v2-report-page__navigation a");
    await expect(links.first()).toBeVisible();
    const boxes = await links.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON() as DOMRect));
    for (const box of boxes) expect(box.height).toBeGreaterThanOrEqual(44);
    const [first, second] = boxes;
    expect(second!.left - first!.right >= 16 || second!.top >= first!.bottom).toBe(true);

    const units = await page.locator(".ds-score-ring__unit").evaluateAll((nodes) => nodes.map((node) => {
      const svg = (node as SVGTextElement).ownerSVGElement!;
      return Number.parseFloat(getComputedStyle(node).fontSize) * (svg.getBoundingClientRect().width / 84);
    }));
    expect(units.length).toBeGreaterThan(0);
    for (const size of units) expect(size).toBeGreaterThanOrEqual(12);
    // La unidad no invade el trazo del anillo (radio interior 28 en unidades del viewBox).
    const outside = await page.locator(".ds-score-ring__unit").evaluateAll((nodes) => nodes.filter((node) => {
      const box = (node as SVGTextElement).getBBox();
      return Math.hypot(box.width / 2, box.y + box.height * 0.8 - 42) > 28;
    }).length);
    expect(outside).toBe(0);

    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
    const shots = process.env.DS_E2E_SHOTS_DIR;
    if (shots) {
      await page.screenshot({ path: `${shots}/report-${width}.png`, fullPage: true, animations: "disabled" });
      await page.evaluate(() => window.scrollTo(0, 900));
      await page.screenshot({ path: `${shots}/report-${width}-scrolled.png`, animations: "disabled" });
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      // El erizo arranca 1 s después de la carga: se le deja entrar en pantalla antes de la captura.
      await page.waitForTimeout(5000);
      await page.screenshot({ path: `${shots}/report-${width}-end.png` });
    }
    await context.close();
  });
}

test("«Solicitar revisión o rectificación» mide al menos 44 px", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: `${E2E_ORIGIN}/app/`, viewport: { width: 375, height: 812 } });
  const page = await context.newPage();
  await page.goto("/app/e2e/harness/accessibility-block.html?case=issues");
  const link = page.getByRole("link", { name: "Solicitar revisión o rectificación" });
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  const shots = process.env.DS_E2E_SHOTS_DIR;
  if (shots) await link.locator("xpath=ancestor::section[1]").screenshot({ path: `${shots}/accessibility-375.png`, animations: "disabled" });
  await context.close();
});

test("al llegar el informe la hierba no se desplaza (CLS)", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: `${E2E_ORIGIN}/app/`, viewport: { width: 412, height: 823 } });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const scores: number[] = [];
    Object.assign(window, { layoutShifts: scores });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) scores.push((entry as PerformanceEntry & { value: number }).value);
    }).observe({ type: "layout-shift", buffered: true });
  });
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(API, async (route) => {
    await held;
    await route.fulfill({ json: reportWithScoreV3({ score: 70 }) });
  });
  await page.goto(`/app/v2/?audit-report=${REPORT}&audit-host=example.org`);
  await expect(page.locator(".ds-audit-v2--loading")).toBeVisible();
  // La posición ya es la del informe mientras carga: un fotograma con la hierba fija la haría saltar después.
  await expect(page.locator(".meadow")).toHaveCSS("position", "relative");
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  release();
  await expect(page.locator(".ds-audit-report__columns:not([aria-busy])")).toBeVisible();
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const total = await page.evaluate(() => (window as unknown as { layoutShifts: number[] }).layoutShifts.reduce((sum, value) => sum + value, 0));
  expect(total).toBeLessThan(0.01);
  await context.close();
});

test("fuera del informe la hierba sigue fija en el borde", async ({ page }) => {
  await page.goto("/app/v2/");
  await expect(page.locator(".meadow")).toHaveCSS("position", "fixed");
});
