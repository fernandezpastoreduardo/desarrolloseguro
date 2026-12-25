import {
  PublicAuditV2PerformanceBudgetInputError,
  type PerformanceBudgetLimits,
} from "./public-audit-v2-performance-budget-types.js";

/*
 * Valores por defecto de P6 (agentic-guidelines/desarrollo-seguro/public-audit-v2-performance-lab.md). Son los valores
 * que la spec fija hoy. La revisión pendiente del presupuesto (2026-12-19) los ampliará al integrar las cuatro cargas
 * por perfil: esa revisión está sin decidir, así que estos valores no se han cambiado.
 */

/** Peticiones por perfil. */
export const PERFORMANCE_BUDGET_DEFAULT_PROFILE_MAX_REQUESTS = 500;
/** Bytes recibidos por perfil (24 MiB). */
export const PERFORMANCE_BUDGET_DEFAULT_PROFILE_MAX_RECEIVED_BYTES = 24 * 1024 * 1024;
/**
 * Tiempo límite del perfil de escritorio desde su inicio (65 s). Antes 60 s: en laboratorio (heraldo.es y talentoypersonas.com,
 * 3 pasadas cada uno, móvil) la carga terminaba entre 57,2 y 58,4 s, y la ventana de observación de 5 s
 * (`PUBLIC_AUDIT_V2_PERFORMANCE_OBSERVATION_TAIL_MS`) no cabía: el perfil devolvía `time_limit` sin medir.
 * 65 s = 58,4 s (peor carga medida) + 5 s de ventana + ~1,6 s de margen.
 */
export const PERFORMANCE_BUDGET_DEFAULT_PROFILE_MAX_ELAPSED_MS = 65_000;
/**
 * Tiempo límite del perfil móvil (100 s). Con 1,6 Mbps, descargar los 12 a 12,8 MB de heraldo.es y talentoypersonas.com
 * ronda los 59 a 62 s, y con 65 s unas cargas terminaban y otras se cortaban (PERF-ESTABLE, 2026-12-25). 100 s admite
 * hasta unos 19 MB de descarga más la ventana de 5 s. Las dos etapas juntas (100 + 65 s más lecturas y arranque) caben
 * en los 245 s del contenedor del navegador.
 */
export const PERFORMANCE_BUDGET_DEFAULT_MOBILE_MAX_ELAPSED_MS = 100_000;
/** Peticiones del agregado de la etapa, con los dos perfiles juntos. */
export const PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_REQUESTS = 1_000;
/** Bytes recibidos del agregado de la etapa (48 MiB). */
export const PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_RECEIVED_BYTES = 48 * 1024 * 1024;

/** Límites por defecto de P6, congelados. */
export const PERFORMANCE_BUDGET_DEFAULT_LIMITS: Readonly<PerformanceBudgetLimits> = Object.freeze({
  profileMaxRequests: PERFORMANCE_BUDGET_DEFAULT_PROFILE_MAX_REQUESTS,
  profileMaxReceivedBytes: PERFORMANCE_BUDGET_DEFAULT_PROFILE_MAX_RECEIVED_BYTES,
  profileMaxElapsedMs: PERFORMANCE_BUDGET_DEFAULT_PROFILE_MAX_ELAPSED_MS,
  mobileMaxElapsedMs: PERFORMANCE_BUDGET_DEFAULT_MOBILE_MAX_ELAPSED_MS,
  stageMaxRequests: PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_REQUESTS,
  stageMaxReceivedBytes: PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_RECEIVED_BYTES,
});

const LIMIT_KEYS = Object.keys(PERFORMANCE_BUDGET_DEFAULT_LIMITS) as (keyof PerformanceBudgetLimits)[];

/**
 * Crea los límites de una etapa. Una clave ausente toma su valor por defecto de P6; una clave presente con un valor
 * que no sea entero seguro positivo (incluido `undefined`) lanza error, para no esconder una configuración rota.
 * El resultado está congelado.
 */
export function createPerformanceBudgetLimits(overrides: Partial<PerformanceBudgetLimits> = {}): PerformanceBudgetLimits {
  const limits = {} as Record<keyof PerformanceBudgetLimits, number>;
  for (const key of LIMIT_KEYS) {
    const value = Object.prototype.hasOwnProperty.call(overrides, key)
      ? overrides[key]
      : PERFORMANCE_BUDGET_DEFAULT_LIMITS[key];
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
      throw new PublicAuditV2PerformanceBudgetInputError(
        "invalid_limit",
        `El límite «${key}» debe ser un entero seguro positivo.`,
      );
    }
    limits[key] = value;
  }
  return Object.freeze(limits as PerformanceBudgetLimits);
}
