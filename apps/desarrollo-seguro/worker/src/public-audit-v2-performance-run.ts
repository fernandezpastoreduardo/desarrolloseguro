import { randomUUID } from "node:crypto";
import type { Browser } from "playwright";
import type { PublicAuditPerformanceMeasurementV1 } from "@desarrolloseguro/core";
import type { BrowserLauncher } from "./public-audit-v2-browser-observation.js";
import type { PublicAuditV2PerformanceProfileLine } from "./performance-runtime-diagnostics.js";
import {
  PERFORMANCE_BUDGET_DEFAULT_MOBILE_MAX_ELAPSED_MS,
  PERFORMANCE_BUDGET_DEFAULT_PROFILE_MAX_ELAPSED_MS,
} from "./public-audit-v2-performance-budget-limits.js";
import { launchPublicAuditV2PerformanceBrowser, createPlaywrightPerformanceSessionPort } from "./public-audit-v2-performance-collector-playwright.js";
import { PERFORMANCE_COLLECTOR_PROFILES } from "./public-audit-v2-performance-collector-profiles.js";
import type { PublicAuditV2PerformanceProfileResult } from "./public-audit-v2-performance-collector-types.js";
import { classifyPerformanceError, type PublicAuditV2PerformanceCollectorOptions } from "./public-audit-v2-performance-collector.js";
import { runPublicAuditV2PerformanceStage } from "./public-audit-v2-performance-stage.js";
import { mapPerformanceStageRow } from "./public-audit-v2-performance-stage-row.js";
import { runFailedDiagnostic } from "./public-audit-v2-performance-stage-diagnostics.js";
import type { PerformanceStageProfileDiagnostic } from "./public-audit-v2-performance-stage-types.js";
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

/** Resultado con diagnósticos seguros (códigos cerrados), un diagnóstico por fila y en el mismo orden. */
export type PublicAuditV2PerformanceRunDetailed = {
  readonly rows: PublicAuditPerformanceMeasurementV1[];
  readonly diagnostics: readonly PerformanceStageProfileDiagnostic[];
};

/** Igual que `runPublicAuditV2PerformanceRun`, pero conserva el diagnóstico de cada perfil (aditivo). */
export async function runPublicAuditV2PerformanceRunDetailed(
  options: PublicAuditV2PerformanceRunOptions,
): Promise<PublicAuditV2PerformanceRunDetailed> {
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
    return { rows: [...result.rows], diagnostics: [...result.diagnostics] };
  } catch (error) {
    const errorClass = classifyPerformanceError(error);
    return {
      rows: notMeasuredPerformanceRows(evidenceRefs, observedAt()),
      diagnostics: PERFORMANCE_BUDGET_PROFILES.map((profile) => runFailedDiagnostic(profile, errorClass)),
    };
  } finally {
    await browser?.close().catch(() => undefined);
  }
}

/**
 * Solo las filas, como antes (contrato del ejecutor sin cambios). Cada perfil fallido o parcial deja además una línea en
 * stderr; el coordinador la reenvía a su registro, porque el stderr del contenedor del ejecutor no se conserva.
 */
export async function runPublicAuditV2PerformanceRun(
  options: PublicAuditV2PerformanceRunOptions,
): Promise<PublicAuditPerformanceMeasurementV1[]> {
  const now = options.now ?? (() => performance.now());
  const startedAt = now();
  const { rows, diagnostics } = await runPublicAuditV2PerformanceRunDetailed(options);
  for (const diagnostic of diagnostics) {
    if (diagnostic.code === "measured") continue;
    // Sin consumo del perfil solo se conoce el tiempo si falló la ejecución entera.
    const elapsedMs = diagnostic.usage?.elapsedMs ?? (diagnostic.code === "run_failed" ? now() - startedAt : null);
    const line: PublicAuditV2PerformanceProfileLine = {
      type: "public_audit_v2_performance_profile",
      profile: diagnostic.profile,
      code: diagnostic.code,
      failureCode: diagnostic.failureCode,
      errorClass: diagnostic.errorClass,
      budgetDimension: diagnostic.budgetDimension,
      captureIssue: diagnostic.captureIssue,
      missingMetrics: [...diagnostic.missingMetrics],
      requests: diagnostic.usage?.requests ?? null,
      receivedBytes: diagnostic.usage?.receivedBytes ?? null,
      elapsedMs: elapsedMs === null ? null : Math.round(elapsedMs),
      limitMs: diagnostic.profile === "mobile"
        ? PERFORMANCE_BUDGET_DEFAULT_MOBILE_MAX_ELAPSED_MS
        : PERFORMANCE_BUDGET_DEFAULT_PROFILE_MAX_ELAPSED_MS,
    };
    process.stderr.write(`${JSON.stringify(line)}\n`);
  }
  return rows;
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
