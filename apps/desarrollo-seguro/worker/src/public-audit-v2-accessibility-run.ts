import type { Browser } from "playwright";
import type { PublicAuditAccessibilityMeasurementV1 } from "@desarrolloseguro/core";
import type { BrowserLauncher } from "./public-audit-v2-browser-observation.js";
import { launchPublicAuditV2PerformanceBrowser } from "./public-audit-v2-performance-collector-playwright.js";
import { createPlaywrightAccessibilityLoadRunner } from "./public-audit-v2-accessibility-collector-playwright.js";
import { runPublicAuditV2AccessibilityStage } from "./public-audit-v2-accessibility-stage.js";
import { ACCESSIBILITY_LOAD_TIMEOUT_MS, ACCESSIBILITY_STAGE_TIMEOUT_MS } from "./public-audit-v2-accessibility-budget.js";

/**
 * Ejecución de la medición de accesibilidad dentro del ejecutor V2 (ACC1, cableado). Usa el mismo lanzador de navegador
 * que la etapa de rendimiento (con el proxy de egreso) y el colector de accesibilidad, que instala la misma puerta de
 * peticiones.
 *
 * Nunca lanza: un fallo de lanzamiento, de la etapa o el agotamiento del presupuesto de tiempo de la etapa se convierte en
 * dos filas `not_measured_failed` («No evaluada»). El presupuesto no cambia ningún otro resultado del análisis.
 */

export type PublicAuditV2AccessibilityRunOptions = {
  readonly targetUrl: string;
  readonly proxyUrl: string;
  /** Tiempo total de la etapa; por defecto el presupuesto propio. */
  readonly stageTimeoutMs?: number;
  readonly launcher?: BrowserLauncher;
  readonly now?: () => number;
  readonly observedAt?: () => string;
};

export async function runPublicAuditV2AccessibilityRun(
  options: PublicAuditV2AccessibilityRunOptions,
): Promise<PublicAuditAccessibilityMeasurementV1[]> {
  const observedAt = options.observedAt ?? (() => new Date().toISOString());
  const now = options.now ?? (() => Date.now());
  const stageTimeoutMs = options.stageTimeoutMs ?? ACCESSIBILITY_STAGE_TIMEOUT_MS;
  let browser: Browser | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    browser = await launchPublicAuditV2PerformanceBrowser({ proxyUrl: options.proxyUrl, launcher: options.launcher });
    const runLoad = createPlaywrightAccessibilityLoadRunner({
      browser,
      targetUrl: options.targetUrl,
      now,
      timeoutMs: ACCESSIBILITY_LOAD_TIMEOUT_MS,
    });
    const stage = runPublicAuditV2AccessibilityStage({ targetUrl: options.targetUrl, observedAt, runLoad });
    const expired = new Promise<never>((_resolve, reject) => {
      deadline = setTimeout(() => reject(new Error("accessibility_stage_deadline")), stageTimeoutMs);
    });
    const result = await Promise.race([stage, expired]);
    return [...result.accessibilityMeasurements];
  } catch {
    return notMeasuredAccessibilityRows(options.targetUrl, observedAt);
  } finally {
    if (deadline !== undefined) clearTimeout(deadline);
    await browser?.close().catch(() => undefined);
  }
}

/**
 * Dos filas `not_measured_failed`, una por perfil. Se obtienen por la propia etapa con una carga que falla, así que no hay
 * ninguna fila escrita a mano y no se toca la red.
 */
export async function notMeasuredAccessibilityRows(
  targetUrl: string,
  observedAt: () => string,
): Promise<PublicAuditAccessibilityMeasurementV1[]> {
  const result = await runPublicAuditV2AccessibilityStage({
    targetUrl,
    observedAt,
    runLoad: async () => {
      throw new Error("accessibility_run_failed");
    },
  });
  return [...result.accessibilityMeasurements];
}
