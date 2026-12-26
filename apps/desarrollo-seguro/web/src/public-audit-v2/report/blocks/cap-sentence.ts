import { CAP_TEXT_50_INFORMATIVE } from "@desarrolloseguro/core/public-audit-rubric-v4-copy";
import { TLS_CAP_TEXT_V1 } from "@desarrolloseguro/core/public-audit-security-dimension-v1";
import { SCORE_V3_COPY } from "../../copy/score-v3-copy.js";

/** Hallazgos que, sin motivo de tope publicado (V3 y V4), acreditan que el tope viene de no respetar el rechazo. */
const REJECTION_FINDINGS = [
  "tracking_storage_persists_after_reject", "tracking_storage_appears_after_reject", "tracking_identifier_after_reject",
];

/**
 * Frase del tope de 50 según su causa. `reason` es el motivo publicado (nota única); sin él se deduce del hallazgo que
 * determina el tope. Una causa sin literal propio usa el genérico del dictamen 16: nunca se nombra una causa que no sea.
 */
export function capSentence50For({ reason, findingCode, presenceOnly }: {
  readonly reason: string | undefined;
  readonly findingCode: string | undefined;
  readonly presenceOnly: boolean;
}): string {
  const inferred = (matches: boolean) => reason === undefined && matches;
  if (reason === "tls_certificate_expired" || inferred(findingCode?.startsWith("tls_certificate_") === true)) return TLS_CAP_TEXT_V1;
  if (reason === "rejection_not_respected_accredited" || inferred(REJECTION_FINDINGS.includes(findingCode ?? ""))) {
    return presenceOnly ? SCORE_V3_COPY.capSentence50Presence : SCORE_V3_COPY.capSentence50;
  }
  if (reason === "informative_breach_accredited") return CAP_TEXT_50_INFORMATIVE;
  return SCORE_V3_COPY.capSentence50Generic;
}
