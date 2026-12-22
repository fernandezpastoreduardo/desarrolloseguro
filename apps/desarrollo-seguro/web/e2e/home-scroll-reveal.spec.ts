import { expect, test, type Browser, type Page } from "@playwright/test";
import { E2E_ORIGIN } from "./support/e2e-origin.js";

// Revelado al hacer scroll de la home estática (T7). La home la publica el globalSetup
// (home-static-global-setup.mjs) en test-results/home-e2e; Vite solo sirve /app/.
const ORIGIN = E2E_ORIGIN;
const HOME_URL = `${ORIGIN}/desarrollo-seguro/`;
const HOME_BUILD_DIRECTORY = "home-e2e";
const REVEAL_TARGETS = "[data-reveal]";

async function serveStaticHome(page: Page) {
  const buildRoot = `${test.info().project.outputDir}/${HOME_BUILD_DIRECTORY}`;
  await page.context().addCookies([{
    name: "ds-first-entry-notice-dismissed",
    value: "1",
    url: `${ORIGIN}/`,
    sameSite: "Lax",
  }]);
  await page.route(`${ORIGIN}/desarrollo-seguro/**`, async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    await route.fulfill({ path: `${buildRoot}${pathname.endsWith("/") ? `${pathname}index.html` : pathname}` });
  });
  await page.route("**/app/assets/site-*.css", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    await route.fulfill({ path: `${buildRoot}/assets/${pathname.slice(pathname.lastIndexOf("/") + 1)}` });
  });
}

async function openHome(browser: Browser, options: { reducedMotion?: "reduce" | "no-preference"; javaScriptEnabled?: boolean } = {}) {
  const context = await browser.newContext({
    reducedMotion: options.reducedMotion ?? "no-preference",
    javaScriptEnabled: options.javaScriptEnabled ?? true,
  });
  const page = await context.newPage();
  await serveStaticHome(page);
  await page.goto(HOME_URL);
  await expect(page.locator(".home-scan-hero")).toBeVisible();
  return { context, page };
}

// Baja despacio: el observador necesita ver cada bloque cruzar la pantalla para revelarlo.
async function scrollThroughPage(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y <= document.body.scrollHeight; y += 300) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
  });
}

test("sections are hidden until they enter the viewport, then stay visible", async ({ browser }) => {
  const { context, page } = await openHome(browser);
  await expect(page.locator("html")).toHaveClass(/js-reveal/);
  await expect(page.locator(".home-cta__panel")).not.toHaveClass(/is-visible/);

  await scrollThroughPage(page);
  await expect.poll(() => page.locator(REVEAL_TARGETS).evaluateAll((elements) => elements.every((element) => element.classList.contains("is-visible")))).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator(".home-cta__panel")).toHaveClass(/is-visible/);
  await context.close();
});

test("the steps light line is drawn once its section is revealed", async ({ browser }) => {
  const { context, page } = await openHome(browser);
  const light = page.locator(".home-steps__light");
  await expect(light).not.toBeInViewport();
  await page.locator(".home-steps__flow").scrollIntoViewIfNeeded();
  await expect.poll(() => light.evaluate((element) => element.getBoundingClientRect().width / (element.parentElement?.getBoundingClientRect().width ?? 1))).toBeGreaterThan(0.95);
  await context.close();
});

test("with reduced motion nothing is hidden and the reveal class is never added", async ({ browser }) => {
  const { context, page } = await openHome(browser, { reducedMotion: "reduce" });
  await expect(page.locator("html")).not.toHaveClass(/js-reveal/);
  const opacities = await page.locator(REVEAL_TARGETS).evaluateAll((elements) => elements.map((element) => getComputedStyle(element).opacity));
  expect(opacities).toHaveLength(9);
  expect(opacities.every((opacity) => opacity === "1")).toBe(true);
  await context.close();
});

test("without JavaScript every section stays visible", async ({ browser }) => {
  const { context, page } = await openHome(browser, { javaScriptEnabled: false });
  await expect(page.locator("html")).not.toHaveClass(/js-reveal/);
  const opacities = await page.locator(REVEAL_TARGETS).evaluateAll((elements) => elements.map((element) => getComputedStyle(element).opacity));
  expect(opacities.every((opacity) => opacity === "1")).toBe(true);
  await context.close();
});
