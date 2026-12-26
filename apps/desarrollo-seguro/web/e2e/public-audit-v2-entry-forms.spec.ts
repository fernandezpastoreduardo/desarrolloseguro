import { expect, test } from "@playwright/test";

// Recorrido de producción (2026-12-25): lo que escribe una persona y el mensaje que debe recibir. Sin pedir análisis.
const CASES: ReadonlyArray<readonly [string, string]> = [
  ["miweb", "Al dominio le falta la terminación"],
  ["https://nope.invalid/x", "Esa dirección no es pública"],
  ["localhost", "Esa dirección no es pública"],
  ["a b.com", "La dirección no puede llevar espacios."],
  ["http://", "Escribe un dominio."],
  ["user@cubbe.es", "No escribas correos ni usuarios"],
  ["192.168.1.1", "Introduce el nombre de la web, no una dirección IP."],
];

for (const [typed, message] of CASES) {
  test(`la entrada ${JSON.stringify(typed)} se explica en lenguaje llano`, async ({ page }) => {
    await page.goto("/app/v2/");
    await page.getByLabel("Dominio a analizar").fill(typed);
    await page.getByRole("button", { name: "Auditar" }).click();
    await expect(page.getByRole("alert").first()).toContainText(message);
    await expect(page.getByRole("alert").first()).not.toContainText("nombres de host");
  });
}
