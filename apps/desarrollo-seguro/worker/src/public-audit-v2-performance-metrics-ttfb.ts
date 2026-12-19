import type { PublicAuditV2NavigationEntryInput } from "./public-audit-v2-performance-metrics-types.js";
import { isFiniteNonNegative } from "./public-audit-v2-performance-metrics-validation.js";

/**
 * TTFB: `responseStart − startTime` de la única entrada de navegación (P4).
 * Cero o varias entradas, instantes no finitos o negativos, o `responseStart` anterior al inicio dan `null`.
 */
export function computeTimeToFirstByteMs(navigations: readonly PublicAuditV2NavigationEntryInput[]): number | null {
  if (!Array.isArray(navigations) || navigations.length !== 1) return null;

  const [navigation] = navigations;
  if (!isFiniteNonNegative(navigation?.startTime) || !isFiniteNonNegative(navigation.responseStart)) return null;
  if (navigation.responseStart < navigation.startTime) return null;

  return navigation.responseStart - navigation.startTime;
}
