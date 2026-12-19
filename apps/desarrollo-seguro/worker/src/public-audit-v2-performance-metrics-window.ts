import { isFiniteNonNegative } from "./public-audit-v2-performance-metrics-validation.js";

/**
 * Cola de observación tras `load`, en ms (P3: «hasta 5 s después del evento load»).
 * La ventana de medición termina en `loadEventEndMs + 5 000`. Las entradas posteriores al cierre no cuentan.
 */
export const PUBLIC_AUDIT_V2_PERFORMANCE_OBSERVATION_TAIL_MS = 5_000;

/** Instante de cierre de la ventana, o `null` si `loadEventEndMs` no es un instante válido (fail-closed). */
export function computeMeasurementWindowEndMs(loadEventEndMs: unknown): number | null {
  if (!isFiniteNonNegative(loadEventEndMs)) return null;
  return loadEventEndMs + PUBLIC_AUDIT_V2_PERFORMANCE_OBSERVATION_TAIL_MS;
}
