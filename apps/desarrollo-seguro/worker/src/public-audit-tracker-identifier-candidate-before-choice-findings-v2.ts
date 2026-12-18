import {
  PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_BEFORE_CHOICE_RULE_V1,
  evaluatePublicAuditTrackerIdentifierCandidateFindingsV1,
  type PublicAuditFactGroupV2,
  type PublicAuditFindingV1,
  type PublicAuditPublishedEvidenceV1,
} from "@desarrolloseguro/core";

/**
 * Hallazgos CANDIDATOS de la regla `tracker_identifier_candidate_before_choice_v1` (C3b-2, rehecha) sobre las filas
 * publicadas de la medición sin cookies antes de elegir. No son acreditados: sin precepto, fuente, consecuencia ni
 * efecto en el resumen o la nota. Especificación:
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md
 *
 * Solo evalúa; no mide ni publica. Sin medición `measured` o sin proveedores devuelve listas vacías.
 */
export type PublicAuditTrackerIdentifierCandidateFindingsV2 = {
  findings: PublicAuditFindingV1[];
  factGroups: PublicAuditFactGroupV2[];
};

export function evaluatePublicAuditTrackerIdentifierCandidateFindingsV2(
  identifierEvidence: readonly PublicAuditPublishedEvidenceV1[],
  createId: () => string,
): PublicAuditTrackerIdentifierCandidateFindingsV2 {
  const findings = evaluatePublicAuditTrackerIdentifierCandidateFindingsV1(identifierEvidence, () => createId());
  return {
    findings,
    factGroups: findings.map((finding) => ({
      factGroupRef: `tracker-identifier-candidate-${finding.findingId}`,
      causalRuleRef: PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_BEFORE_CHOICE_RULE_V1,
      findingIds: [finding.findingId],
      evidenceRefs: finding.evidenceRefs,
    })),
  };
}
