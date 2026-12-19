import type { PublicAuditV2LayoutShiftEntryInput } from "./public-audit-v2-performance-metrics-types.js";
import { isFiniteNonNegative } from "./public-audit-v2-performance-metrics-validation.js";

/** Hueco máximo entre dos cambios de la misma ventana de sesión (ms). Criterio de la spec (P4): gap ≤ 1 s. */
export const CLS_SESSION_GAP_MS = 1_000;
/** Duración máxima de una ventana de sesión (ms). Criterio de la spec (P4): máximo 5 s. */
export const CLS_SESSION_MAX_MS = 5_000;

/**
 * CLS por ventanas de sesión, como Lighthouse: se ignoran los cambios con `hadRecentInput`; un cambio abre
 * ventana nueva si dista más de 1 s del anterior o si la ventana superaría 5 s desde su primer cambio; el CLS es
 * la mayor suma de las ventanas. Sin cambios válidos dentro de la ventana el CLS es 0 (medido, no ausente).
 * Propuesta propia: se ordenan los cambios por `startTime` antes de agrupar, y los límites de 1 s y 5 s se
 * aplican como `≤` (ver la spec, pregunta de límites).
 * Una entrada malformada (instante, valor o `hadRecentInput` no válidos) da `null`.
 */
export function computeCumulativeLayoutShift(
  shifts: readonly PublicAuditV2LayoutShiftEntryInput[],
  windowEndMs: number,
): number | null {
  if (!Array.isArray(shifts)) return null;
  const wellFormed = shifts.every((entry) =>
    isFiniteNonNegative(entry?.startTime) &&
    isFiniteNonNegative(entry.value) &&
    typeof entry.hadRecentInput === "boolean");
  if (!wellFormed) return null;

  const counted = shifts
    .filter((entry) => !entry.hadRecentInput && entry.startTime <= windowEndMs)
    .sort((left, right) => left.startTime - right.startTime);

  let bestSum = 0;
  let windowSum = 0;
  let windowStartMs = 0;
  let previousMs = 0;
  counted.forEach((entry, index) => {
    const startsNewWindow = index === 0 ||
      entry.startTime - previousMs > CLS_SESSION_GAP_MS ||
      entry.startTime - windowStartMs > CLS_SESSION_MAX_MS;
    if (startsNewWindow) {
      windowSum = 0;
      windowStartMs = entry.startTime;
    }
    windowSum += entry.value;
    previousMs = entry.startTime;
    bestSum = Math.max(bestSum, windowSum);
  });

  return bestSum;
}
