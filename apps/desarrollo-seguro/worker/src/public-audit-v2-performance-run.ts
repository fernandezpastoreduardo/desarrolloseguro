import { randomUUID } from "node:crypto";
import type { Browser } from "playwright";
import type { PublicAuditPerformanceMeasurementV1 } from "@desarrolloseguro/core";
import type { BrowserLauncher } from "./public-audit-v2-browser-observation.js";
import { launchPublicAuditV2PerformanceBrowser, createPlaywrightPerformanceSessionPort } from "./public-audit-v2-performance-collector-playwright.js";
import { PERFORMANCE_COLLECTOR_PROFILES } from "./public-audit-v2-performance-collector-profiles.js";
import type { PublicAuditV2PerformanceProfileResult } from "./public-audit-v2-performance-collector-types.js";
import type { PublicAuditV2PerformanceCollectorOptions } from "./public-audit-v2-performance-collector.js";
import { runPublicAuditV2PerformanceStage } from "./public-audit-v2-performance-stage.js";
import { mapPerformanceStageRow } from "./public-audit-v2-performance-stage-row.js";
import { PERFORMANCE_BUDGET_PROFILES, type PerformanceBudgetProfile } from "./public-audit-v2-performance-budget-types.js";

/**
 * Ejecución de la etapa de rendimiento dentro del ejecutor V2 (tarea 7b de la spec de rendimiento). Lanza el navegador
 * con el proxy de egreso, ejecuta la etapa y devuelve exactamente dos filas `performance_measurement`.
 *
 * Nunca lanza: cualquier fallo (lanzamiento, etapa o cierre) se convierte en dos filas `not_measured_failed`, para que
 * una medición de rendimiento jamás rompa el análisis. Las referencias de evidencia y el instante son inyectables.
 */

export type PublicAuditV2PerformanceRunOptions = {
  readonly targetUrl: string;
  readonly proxyUrl: string;
  readonly launcher?: BrowserLauncher;
  /** Colector de un perfil; por defecto el real. Solo para pruebas. */
  readonly collectProfile?: (options: PublicAuditV2PerformanceCollectorOptions) => Promise<PublicAuditV2PerformanceProfileResult>;
  readonly now?: () => number;
  readonly createEvidenceRef?: () => string;
  readonly observedAt?: () => string;
};

export async function runPublicAuditV2PerformanceRun(
  options: PublicAuditV2PerformanceRunOptions,
): Promise<PublicAuditPerformanceMeasurementV1[]> {
  const now = options.now ?? (() => performance.now());
  const observedAt = options.observedAt ?? (() => new Date().toISOString());
  const createEvidenceRef = options.createEvidenceRef ?? randomUUID;
  const evidenceRefs = { mobile: createEvidenceRef(), desktop: createEvidenceRef() };
  let browser: Browser | undefined;
  try {
    browser = await launchPublicAuditV2PerformanceBrowser({ proxyUrl: options.proxyUrl, launcher: options.launcher });
    const result = await runPublicAuditV2PerformanceStage({
      targetUrl: options.targetUrl,
      sessions: createPlaywrightPerformanceSessionPort(browser),
      now,
      observedAt,
      evidenceRefs,
      ...(options.collectProfile === undefined ? {} : { collectProfile: options.collectProfile }),
    });
    return [...result.rows];
  } catch {
    return notMeasuredPerformanceRows(evidenceRefs, observedAt());
  } finally {
    await browser?.close().catch(() => undefined);
  }
}

/**
 * Dos filas `not_measured_failed`, una por perfil, con la referencia de evidencia de cada uno. Se usa cuando la
 * ejecución de rendimiento no devuelve filas válidas: la nota de rendimiento queda sin valor y el resto del informe no cambia.
 */
export function notMeasuredPerformanceRows(
  evidenceRefs: Readonly<Record<PerformanceBudgetProfile, string>>,
  observedAt: string,
): PublicAuditPerformanceMeasurementV1[] {
  return PERFORMANCE_BUDGET_PROFILES.map((profile) => mapPerformanceStageRow(
    {
      status: "not_measured_failed",
      profile,
      throttling: PERFORMANCE_COLLECTOR_PROFILES[profile].throttlingLabel,
    },
    { evidenceRef: evidenceRefs[profile], observedAt },
  ));
}
