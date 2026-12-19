import type {
  PublicAuditV2LargestContentfulPaintEntryInput,
  PublicAuditV2PaintEntryInput,
} from "./public-audit-v2-performance-metrics-types.js";
import { isFiniteNonNegative } from "./public-audit-v2-performance-metrics-validation.js";

const FIRST_CONTENTFUL_PAINT = "first-contentful-paint";

/**
 * FCP: instante de la única entrada `first-contentful-paint`, dentro de la ventana.
 * Cero entradas, varias entradas o una fuera de ventana dan `null`. Cualquier entrada `paint` malformada también.
 */
export function computeFirstContentfulPaintMs(
  paints: readonly PublicAuditV2PaintEntryInput[],
  windowEndMs: number,
): number | null {
  if (!Array.isArray(paints)) return null;
  const wellFormed = paints.every((entry) =>
    typeof entry?.name === "string" && isFiniteNonNegative(entry.startTime));
  if (!wellFormed) return null;

  const fcpEntries = paints.filter((entry) => entry.name === FIRST_CONTENTFUL_PAINT);
  if (fcpEntries.length !== 1) return null;

  const [fcp] = fcpEntries;
  return fcp.startTime <= windowEndMs ? fcp.startTime : null;
}

/**
 * LCP: último candidato de `largest-contentful-paint` dentro de la ventana. «Último» es el de mayor `startTime`;
 * con entradas en orden cronológico coincide con la última entrada registrada (propuesta propia, ver la spec).
 * Sin candidatos dentro de la ventana, o con una entrada malformada, da `null`.
 */
export function computeLargestContentfulPaintMs(
  candidates: readonly PublicAuditV2LargestContentfulPaintEntryInput[],
  windowEndMs: number,
): number | null {
  if (!Array.isArray(candidates)) return null;
  if (!candidates.every((entry) => isFiniteNonNegative(entry?.startTime))) return null;

  const inWindow = candidates.filter((entry) => entry.startTime <= windowEndMs);
  if (inWindow.length === 0) return null;

  return inWindow.reduce((latest, entry) => Math.max(latest, entry.startTime), 0);
}
