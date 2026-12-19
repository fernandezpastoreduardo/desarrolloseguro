import type { PublicAuditPerformanceMeasurementV1 } from "@desarrolloseguro/core";
import { PublicAuditV2PerformanceStageBudget } from "./public-audit-v2-performance-budget-stage.js";
import { createPerformanceBudgetLimits } from "./public-audit-v2-performance-budget-limits.js";
import type {
  PerformanceBudgetLimits,
  PerformanceBudgetProfile,
} from "./public-audit-v2-performance-budget-types.js";
import {
  collectPublicAuditV2PerformanceProfile,
  type PublicAuditV2PerformanceCollectorOptions,
} from "./public-audit-v2-performance-collector.js";
import { PERFORMANCE_COLLECTOR_PROFILES } from "./public-audit-v2-performance-collector-profiles.js";
import type { PerformanceSessionPort } from "./public-audit-v2-performance-collector-session.js";
import type { PublicAuditV2PerformanceProfileResult } from "./public-audit-v2-performance-collector-types.js";
import {
  diagnosticFromProfileResult,
  diagnosticFromThrownError,
} from "./public-audit-v2-performance-stage-diagnostics.js";
import { mapPerformanceStageRow } from "./public-audit-v2-performance-stage-row.js";
import type {
  PerformanceStageProfileDiagnostic,
  PerformanceStageRowSource,
  PublicAuditV2PerformanceStageResult,
} from "./public-audit-v2-performance-stage-types.js";

/**
 * Orquestador de la etapa de rendimiento V2 (tarea 7a de agentic-guidelines/desarrollo-seguro/public-audit-v2-performance-lab.md).
 *
 * Mide móvil y escritorio, uno tras otro, cada uno en su propio contexto. El presupuesto de la etapa se abre una vez y
 * cada perfil abre su presupuesto con el reloj inyectado. Devuelve siempre dos filas, en el orden del contrato, aunque
 * un perfil falle: un fallo de un perfil no oculta ni cancela el otro.
 *
 * Decisiones propias (pendientes de confirmar, ver la spec):
 * - Los perfiles se miden en serie, no en paralelo, para que la limitación de uno no afecte a la medición del otro.
 * - Cualquier error que lance la medición de un perfil (incluidos los de entrada del presupuesto) se convierte en
 *   `not_measured_failed` con diagnóstico de código cerrado. Nunca se sustituye por un valor por defecto.
 * - Los errores del reloj de `observedAt` y del mapeo a fila no se capturan: son errores de programación del llamador.
 *
 * Sin cableado: no toca el coordinador, el informe ni la bandera (tarea 7b).
 */

export type PublicAuditV2PerformanceStageOptions = {
  readonly targetUrl: string;
  readonly sessions: PerformanceSessionPort;
  /** Reloj inyectado, en ms. Mismo reloj para los presupuestos y el colector. */
  readonly now: () => number;
  /** Instante de observación en formato canónico UTC (`toISOString`), inyectado por quien llama. */
  readonly observedAt: () => string;
  /** Referencia de evidencia por perfil (UUID), inyectada por quien llama. */
  readonly evidenceRefs: Readonly<Record<PerformanceBudgetProfile, string>>;
  /** Cupos a sobrescribir. Los no indicados toman los valores por defecto de P6. */
  readonly limits?: Partial<PerformanceBudgetLimits>;
  /** Colector de un perfil. Por defecto el real; permite dobles en pruebas. */
  readonly collectProfile?: (
    options: PublicAuditV2PerformanceCollectorOptions,
  ) => Promise<PublicAuditV2PerformanceProfileResult>;
};

type ProfileEntry = {
  readonly row: PublicAuditPerformanceMeasurementV1;
  readonly diagnostic: PerformanceStageProfileDiagnostic;
};

type StageContext = {
  readonly options: PublicAuditV2PerformanceStageOptions;
  readonly stageBudget: PublicAuditV2PerformanceStageBudget;
  readonly collect: (options: PublicAuditV2PerformanceCollectorOptions) => Promise<PublicAuditV2PerformanceProfileResult>;
};

type Collected =
  | { readonly kind: "result"; readonly result: PublicAuditV2PerformanceProfileResult }
  | { readonly kind: "thrown"; readonly error: unknown };

export async function runPublicAuditV2PerformanceStage(
  options: PublicAuditV2PerformanceStageOptions,
): Promise<PublicAuditV2PerformanceStageResult> {
  const limits = createPerformanceBudgetLimits(options.limits);
  const context: StageContext = {
    options,
    stageBudget: new PublicAuditV2PerformanceStageBudget(limits),
    collect: options.collectProfile ?? collectPublicAuditV2PerformanceProfile,
  };

  const mobile = await measureProfile("mobile", context);
  const desktop = await measureProfile("desktop", context);

  return {
    rows: [mobile.row, desktop.row],
    diagnostics: [mobile.diagnostic, desktop.diagnostic],
    stageUsage: context.stageBudget.aggregateUsage(),
  };
}

async function measureProfile(profile: PerformanceBudgetProfile, context: StageContext): Promise<ProfileEntry> {
  const { options } = context;
  const collected = await collectSafely(profile, context);
  const observedAt = options.observedAt();
  const evidenceRef = options.evidenceRefs[profile];

  if (collected.kind === "result") {
    const row = mapPerformanceStageRow(collected.result, { evidenceRef, observedAt });
    return { row, diagnostic: diagnosticFromProfileResult(collected.result, row) };
  }

  const source: PerformanceStageRowSource = {
    status: "not_measured_failed",
    profile,
    throttling: PERFORMANCE_COLLECTOR_PROFILES[profile].throttlingLabel,
  };
  return {
    row: mapPerformanceStageRow(source, { evidenceRef, observedAt }),
    diagnostic: diagnosticFromThrownError(profile, collected.error),
  };
}

/** Abre el presupuesto del perfil y lo mide. Cualquier error queda capturado como resultado, sin valores por defecto. */
async function collectSafely(profile: PerformanceBudgetProfile, context: StageContext): Promise<Collected> {
  const { options } = context;
  try {
    const budget = context.stageBudget.openProfile(profile, options.now());
    const result = await context.collect({
      settings: PERFORMANCE_COLLECTOR_PROFILES[profile],
      targetUrl: options.targetUrl,
      sessions: options.sessions,
      budget,
      now: options.now,
    });
    return { kind: "result", result };
  } catch (error) {
    return { kind: "thrown", error };
  }
}
