import { expect, test, type Browser, type Page } from "@playwright/test";
import { E2E_ORIGIN } from "./support/e2e-origin.js";

// Cinta de hallazgos y cinco lentes de la home estática (T6). La home la publica el globalSetup
// (home-static-global-setup.mjs) en test-results/home-e2e; Vite solo sirve /app/.
const ORIGIN = E2E_ORIGIN;
const HOME_URL = `${ORIGIN}/desarrollo-seguro/`;
const HOME_BUILD_DIRECTORY = "home-e2e";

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

async function openHome(browser: Browser, reducedMotion: "reduce" | "no-preference") {
  const context = await browser.newContext({ reducedMotion });
  const page = await context.newPage();
  await serveStaticHome(page);
  await page.goto(HOME_URL);
  await expect(page.locator(".home-ticker")).toBeVisible();
  return { context, page };
}

function tickerPlayState(page: Page) {
  return page.locator(".home-ticker__track").evaluate((track) => getComputedStyle(track).animationPlayState);
}

test("the findings ticker moves and pauses while the pointer is over it", async ({ browser }) => {
  const { context, page } = await openHome(browser, "no-preference");
  await expect.poll(() => page.locator(".home-ticker__track").evaluate((track) => getComputedStyle(track).animationName)).toBe("home-ticker-move");
  await expect.poll(() => tickerPlayState(page)).toBe("running");
  await page.locator(".home-ticker").hover();
  await expect.poll(() => tickerPlayState(page)).toBe("paused");
  await context.close();
});

test("the ticker is static under reduced motion and shows every finding", async ({ browser }) => {
  const { context, page } = await openHome(browser, "reduce");
  await expect.poll(() => page.locator(".home-ticker__track").evaluate((track) => getComputedStyle(track).animationName)).toBe("none");
  const repeatCopy = page.locator(".home-ticker__set--repeat");
  await expect(repeatCopy).toBeHidden();
  await expect(page.locator(".home-ticker__set").first().locator("li")).toHaveCount(8);
  await context.close();
});

test("the lens glow follows a mouse pointer and stays off under reduced motion", async ({ browser }) => {
  const reduced = await openHome(browser, "reduce");
  const reducedLens = reduced.page.locator(".home-lens--legal");
  await reducedLens.hover({ position: { x: 40, y: 40 } });
  await reduced.page.mouse.move(120, 160);
  const reducedGlow = await reducedLens.evaluate((cell) => cell.style.getPropertyValue("--mx"));
  expect(reducedGlow).toBe("");
  await reduced.context.close();

  const { context, page } = await openHome(browser, "no-preference");
  const lens = page.locator(".home-lens--privacy");
  await lens.hover({ position: { x: 40, y: 40 } });
  await page.mouse.move(90, 70);
  await expect.poll(() => lens.evaluate((cell) => cell.style.getPropertyValue("--mx"))).not.toBe("");
  await context.close();
});
