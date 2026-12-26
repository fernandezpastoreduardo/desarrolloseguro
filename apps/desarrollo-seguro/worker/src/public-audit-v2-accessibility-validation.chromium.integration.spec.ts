import { existsSync } from "node:fs";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readSnapshot } from "./public-audit-v2-accessibility-collector-playwright.js";
import { evaluateAccessibilityLoadV1 } from "./public-audit-v2-accessibility-load-evaluator.js";
import { ACCESSIBILITY_VALIDATION_CASES_V1, type AccessibilityValidationCaseV1 } from "./public-audit-v2-accessibility-validation-cases.js";

/*
 * Validación de las seis comprobaciones con Chromium real y el mismo lector y evaluador que producción, sobre páginas
 * sintéticas cargadas con `setContent` (sin red). Un caso con `knownDefect` se exige como fallo: al corregir el detector
 * la prueba lo avisa y se le quita la marca.
 */
const chromiumAvailable = existsSync(chromium.executablePath());

// En CI no se omite: sin Chromium, falla.
describe.skipIf(!chromiumAvailable && process.env.CI === undefined)("validación de accesibilidad V2 (Chromium real)", () => {
  let browser: Browser;
  beforeAll(async () => { browser = await chromium.launch({ headless: true }); }, 60_000);
  afterAll(async () => { await browser?.close().catch(() => undefined); });

  async function verdict({ check, html }: AccessibilityValidationCaseV1): Promise<string> {
    const context = await browser.newContext({ viewport: { width: 1350, height: 940 } });
    try {
      const page = await context.newPage();
      await page.setContent(html);
      const snapshot = await readSnapshot(page, await context.newCDPSession(page));
      const [result] = evaluateAccessibilityLoadV1(snapshot, {
        profile: "desktop", loadNumber: 1, requestedUrl: "https://example.org/", finalUrl: "https://example.org/",
        measuredAt: "2026-12-26T10:00:00.000Z", browser: { name: "Chromium", version: "x" },
        viewport: { width: 1350, height: 940 }, consentState: "not_interacted",
      }, [check]);
      // Sin ningún elemento de su clase la comprobación no se da por superada, pero tampoco señala nada.
      const nothingFound = result!.state === "evaluated_pass" || result!.reasonCode === "element_not_evaluable";
      return result!.state === "evaluated_issue" ? "issue" : nothingFound ? "pass" : result!.state;
    } finally {
      await context.close();
    }
  }

  const title = (entry: AccessibilityValidationCaseV1) => `${entry.check} · ${entry.expected} · ${entry.id}`;
  for (const entry of ACCESSIBILITY_VALIDATION_CASES_V1) {
    const body = async () => { expect(await verdict(entry)).toBe(entry.expected); };
    if (entry.knownDefect === undefined) it(title(entry), body, 30_000);
    else it.fails(`${title(entry)} [defecto conocido: ${entry.knownDefect}]`, body, 30_000);
  }
});
