import { expect, test, type Browser } from "@playwright/test";
import { E2E_ORIGIN } from "./support/e2e-origin.js";

// La cookie ds-theme es compartida con las páginas estáticas (path "/"). Aquí se
// simula la escritura de theme.js con esa misma forma y se comprueba que /app/ la respeta.
const PORTAL_ORIGIN = E2E_ORIGIN;
const ACKNOWLEDGEMENT = {
  name: "ds-first-entry-notice-dismissed",
  value: "1",
  url: `${PORTAL_ORIGIN}/`,
  sameSite: "Lax" as const,
};

async function openPortal(browser: Browser, colorScheme: "light" | "dark", theme?: "light" | "dark") {
  const context = await browser.newContext({ colorScheme });
  await context.addCookies([ACKNOWLEDGEMENT]);
  if (theme) {
    await context.addCookies([{ name: "ds-theme", value: theme, url: `${PORTAL_ORIGIN}/`, sameSite: "Lax" }]);
  }
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "¿Qué se ve desde fuera?" })).toBeVisible();
  return { context, page };
}

test("a light cookie from the static site wins over a dark system preference", async ({ browser }) => {
  const { context, page } = await openPortal(browser, "dark", "light");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.getByRole("button", { name: "Cambiar a modo oscuro" })).toBeVisible();
  await context.close();
});

test("a dark cookie wins over a light system preference", async ({ browser }) => {
  const { context, page } = await openPortal(browser, "light", "dark");
  expect(await page.locator("html").getAttribute("data-theme")).toBeNull();
  await expect(page.getByRole("button", { name: "Cambiar a modo claro" })).toBeVisible();
  await context.close();
});

test("without a cookie the theme follows the system and nothing is stored until a click", async ({ browser }) => {
  const { context, page } = await openPortal(browser, "dark");
  expect(await page.locator("html").getAttribute("data-theme")).toBeNull();
  expect((await context.cookies()).some(({ name }) => name === "ds-theme")).toBe(false);

  await page.getByRole("button", { name: "Cambiar a modo claro" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  const themeCookie = (await context.cookies()).find(({ name }) => name === "ds-theme");
  expect(themeCookie?.value).toBe("light");
  expect(themeCookie?.path).toBe("/");
  expect(themeCookie?.sameSite).toBe("Lax");
  await context.close();
});
