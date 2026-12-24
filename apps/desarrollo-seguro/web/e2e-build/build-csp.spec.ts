import { expect, test, type Page } from "@playwright/test";

// Recorrido contra el BUILD servido con la Content-Security-Policy que genera la compilación
// (nginx-security-headers.conf). Ninguna violación es aceptable: se escucha el evento
// securitypolicyviolation de cada documento y los mensajes de consola que Chromium emite al bloquear
// (texto «Refused to … Content Security Policy»). Solo estos cuentan; otros errores de consola
// (p. ej. una API simulada que responde 404) no son de la CSP y no se evalúan aquí.

const CSP_CONSOLE_TEXT = /Content Security Policy|Refused to /u;

async function listenForCspViolations(page: Page): Promise<string[]> {
  const consoleViolations: string[] = [];
  page.on("console", (message) => {
    if (CSP_CONSOLE_TEXT.test(message.text())) {
      consoleViolations.push(`${message.type()}: ${message.text()}`);
    }
  });
  await page.addInitScript(() => {
    const events: { directive: string; blockedUri: string; sample: string }[] = [];
    Object.defineProperty(window, "__dsCspViolations", { value: events });
    document.addEventListener("securitypolicyviolation", (event) => {
      events.push({
        directive: event.effectiveDirective,
        blockedUri: event.blockedURI,
        sample: event.sample,
      });
    });
  });
  return consoleViolations;
}

async function expectNoCspViolations(page: Page, consoleViolations: string[]): Promise<void> {
  const eventViolations = await page.evaluate(
    () => (window as unknown as { __dsCspViolations?: unknown[] }).__dsCspViolations ?? null,
  );
  expect(eventViolations, "el oyente de securitypolicyviolation debe estar instalado").not.toBeNull();
  expect(eventViolations).toEqual([]);
  expect(consoleViolations).toEqual([]);
}

async function expectStylesheetApplied(page: Page): Promise<void> {
  // Prueba de que la hoja de la CSP se aplica y no se pasa en vacío.
  const rules = await page.evaluate(() =>
    [...document.styleSheets].reduce((total, sheet) => total + sheet.cssRules.length, 0),
  );
  expect(rules).toBeGreaterThan(0);
}

test("el portal /app/ se pinta con la CSP real sin violaciones", async ({ page }) => {
  const consoleViolations = await listenForCspViolations(page);
  await page.goto("/app/");
  // El arranque embebido y el módulo de entrada han renderizado la aplicación.
  await expect(page.locator("#root > *").first()).toBeAttached();
  await expectStylesheetApplied(page);
  await expectNoCspViolations(page, consoleViolations);
});

test("la home se pinta con la CSP real sin violaciones y sigue sin violaciones al desplazarse", async ({ page }) => {
  const consoleViolations = await listenForCspViolations(page);
  await page.goto("/desarrollo-seguro/");
  await expect(page.getByRole("link", { name: "Desarrollo Seguro, inicio" }).first()).toBeVisible();
  await expectStylesheetApplied(page);
  // Desplazarse activa los guiones diferidos de la home (revelado al hacer scroll, fondo del cursor).
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.mouse.move(200, 200);
  await page.mouse.move(640, 400);
  await expectNoCspViolations(page, consoleViolations);
});
