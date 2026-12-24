/**
 * Bloque `partialNoteV1` del informe (decisión del desarrollador 2026-12-24). Se calcula solo con la bandera encendida,
 * desde las dimensiones de la nota V3 con sus pesos normales (45/45/10). Si no hay fuente de dimensiones (observación no
 * completa), todas las dimensiones quedan no evaluadas y el resultado es `sin_cifra`: nunca un 0 inventado.
 */
import { computePartialNoteFromDimensionsV1 } from "@desarrolloseguro/core/public-audit-partial-note-dimensions-v1";
import type { PublicAuditPublishedPartialNoteV1 } from "@desarrolloseguro/core/public-audit-published-partial-note-v1";
import type { DimensionKey, DimensionState } from "@desarrolloseguro/core/public-audit-rubric-v3-score";
import { PUBLIC_AUDIT_SCORE_V3_WEIGHTS_V1 } from "./public-audit-v2-score-v3-weights.js";
import type { PublicAuditScoreV3PublicationOption } from "./public-audit-v2-score-v3-publication.js";

const NOT_EVALUATED_DIMENSIONS: Readonly<Record<DimensionKey, DimensionState>> = {
  privacy: { status: "not_evaluated" },
  legal: { status: "not_evaluated" },
  performance: { status: "not_evaluated" },
};

/** Bloque para el compositor: `undefined` salvo con la nota V3 y la bandera de la nota parcial encendidas. */
export function resolvePublicAuditPartialNoteV1ForReport(
  option: PublicAuditScoreV3PublicationOption | undefined,
): PublicAuditPublishedPartialNoteV1 | undefined {
  if (option === undefined || !option.enabled || option.partialNoteV1 !== true) return undefined;
  const dimensions = option.source?.dimensions ?? NOT_EVALUATED_DIMENSIONS;
  return computePartialNoteFromDimensionsV1(dimensions, PUBLIC_AUDIT_SCORE_V3_WEIGHTS_V1.normal);
}
