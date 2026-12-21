import { isDeepStrictEqual } from "node:util";
import {
  combinePublicAuditV2Absence,
  type PublicAuditV2AbsenceCombinationInputV2,
} from "./public-audit-v2-absence-combiner.js";
import {
  evaluatePublicAuditV2NoNoticeFindingsV2,
  PublicAuditV2NoNoticeFindingError,
  type PublicAuditV2NoNoticeFindingOutputV2,
} from "./public-audit-v2-no-notice-finding.js";
import type { PublicAuditRunV2 } from "@desarrolloseguro/core";

/**
 * Validador causal del hallazgo `no_notice_unexempt_cookies_before_choice` (criterio 17 de la spec
 * `public-audit-v2-no-notice-cookies.md`). Recalcula el combinador y el hallazgo desde las entradas y la medición del run,
 * y exige igualdad estructural con lo publicado. Cualquier diferencia (severidad, evidencias, textos, topes, consecuencia
 * legal) rechaza el hallazgo. No se ejecuta todavía desde el informe: lo conecta T5.
 */
export type PublicAuditV2NoNoticeValidationInputV2 = {
  absence: PublicAuditV2AbsenceCombinationInputV2;
  run: Pick<PublicAuditRunV2, "deterministicMeasurements">;
};

export function validatePublicAuditV2NoNoticeFindingV2(
  published: PublicAuditV2NoNoticeFindingOutputV2,
  input: PublicAuditV2NoNoticeValidationInputV2,
): boolean {
  const combination = combinePublicAuditV2Absence(input.absence);
  const publishedId = published.findings[0]?.findingId ?? "";
  let expected: PublicAuditV2NoNoticeFindingOutputV2;
  try {
    expected = evaluatePublicAuditV2NoNoticeFindingsV2({ combination, run: input.run }, () => publishedId);
  } catch (error) {
    // Sin filas medidas no hay hallazgo recalculable: lo publicado no puede coincidir.
    if (error instanceof PublicAuditV2NoNoticeFindingError) return false;
    throw error;
  }
  return isDeepStrictEqual(expected, published);
}
