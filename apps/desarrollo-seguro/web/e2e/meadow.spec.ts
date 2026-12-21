import { expect, test, type Browser, type Page, type TestInfo } from "@playwright/test";
import { E2E_ORIGIN } from "./support/e2e-origin.js";

// Hierba y erizo (agentic-guidelines/desarrollo-seguro/meadow-hedgehog.md). La home estática se publica
// con el globalSetup en test-results/home-e2e; /app/ se sirve desde Vite.
const ORIGIN = E2E_ORIGIN;
const STATIC_HOME_URL = `${ORIGIN}/desarrollo-seguro/`;
const APP_URL = `${ORIGIN}/app/`;
const MOBILE_VIEWPORT = { width: 390, height: 844 };

async function serveStaticHome(page: Page, testInfo: TestInfo) {
  const buildRoot = `${testInfo.project.outputDir}/home-e2e`;
  await page.context().addCookies([{ name: "ds-first-entry-notice-dismissed", value: "1", url: `${ORIGIN}/`, sameSite: "Lax" }]);
  await page.route(`${ORIGIN}/desarrollo-seguro/**`, async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    await route.fulfill({ path: `${buildRoot}${pathname.endsWith("/") ? `${pathname}index.html` : pathname}` });
  });
  await page.route("**/app/assets/site-*.css", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    await route.fulfill({ path: `${buildRoot}/assets/${pathname.slice(pathname.lastIndexOf("/") + 1)}` });
  });
}

async function openPage(browser: Browser, testInfo: TestInfo, options: { url: string; viewport?: { width: number; height: number }; reducedMotion?: "reduce" | "no-preference" }) {
  const context = await browser.newContext({ viewport: options.viewport, reducedMotion: options.reducedMotion ?? "no-preference" });
  const page = await context.newPage();
  if (options.url === STATIC_HOME_URL) await serveStaticHome(page, testInfo);
  await page.goto(options.url);
  await expect(page.locator(".meadow")).toHaveCount(1);
  await expect(page.locator(".meadow .hog")).toBeVisible();
  return { context, page };
}

// Con pointer-events: none la capa deja pasar el puntero: en el borde inferior responde el contenido de debajo.
async function elementAtBottomCenter(page: Page) {
  return page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    const element = document.elementFromPoint(window.innerWidth / 2, window.innerHeight - 8);
    return { insideMeadow: Boolean(element?.closest(".meadow")), tag: element?.tagName ?? "" };
  });
}

test("the static home shows one decorative meadow that never intercepts the pointer", async ({ browser }, testInfo) => {
  const { context, page } = await openPage(browser, testInfo, { url: STATIC_HOME_URL });
  const meadow = page.locator(".meadow");
  await expect(meadow).toHaveAttribute("aria-hidden", "true");
  await expect(meadow).toHaveCSS("pointer-events", "none");
  await expect(page.locator(".meadow .grass--back")).toHaveCount(1);
  await expect(page.locator(".meadow .grass--front")).toHaveCount(1);
  const probe = await elementAtBottomCenter(page);
  expect(probe.insideMeadow).toBe(false);
  await context.close();
});

test("the app shows the same meadow on /app/ and does not intercept the pointer", async ({ browser }, testInfo) => {
  const { context, page } = await openPage(browser, testInfo, { url: APP_URL });
  await expect(page.locator(".meadow")).toHaveAttribute("aria-hidden", "true");
  const probe = await elementAtBottomCenter(page);
  expect(probe.insideMeadow).toBe(false);
  await context.close();
});

test("under reduced motion the hedgehog stands still facing left", async ({ browser }, testInfo) => {
  const { context, page } = await openPage(browser, testInfo, { url: APP_URL, reducedMotion: "reduce" });
  const hog = page.locator(".meadow .hog");
  await expect(hog).toHaveClass(/is-left/u);
  await expect(hog).not.toHaveClass(/is-walking/u);
  await context.close();
});

test("the meadow does not create horizontal overflow on a phone-sized viewport", async ({ browser }, testInfo) => {
  const { context, page } = await openPage(browser, testInfo, { url: STATIC_HOME_URL, viewport: MOBILE_VIEWPORT });
  const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
  expect(widths.scroll).toBe(widths.inner);
  await context.close();
});
