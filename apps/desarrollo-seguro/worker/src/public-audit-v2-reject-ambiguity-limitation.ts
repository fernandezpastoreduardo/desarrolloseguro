import type { PublicAuditV2RejectAmbiguityDetail } from "./public-audit-v2-consent-reject-ambiguity.js";

/**
 * CUB2 C: la ambigüedad del rechazo se declara en el informe solo cuando hay exactamente dos candidatos a rechazar y
 * están en el mismo gestor de consentimiento (texto aprobado B6). Cualquier otra forma de ambigüedad no entra en el
 * informe. Función pura: la bandera del localizador la aplica quien llama.
 */
export function rejectAmbiguityReportLimitationOf(detail: PublicAuditV2RejectAmbiguityDetail | null | undefined): boolean {
  return detail !== null && detail !== undefined && detail.candidateCount === 2 && detail.mechanismCount === 1 &&
    detail.tieReason === "multiple_candidates_same_mechanism";
}
