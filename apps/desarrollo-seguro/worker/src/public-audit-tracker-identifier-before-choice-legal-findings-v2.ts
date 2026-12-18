import {
  PUBLIC_AUDIT_SOURCES_V2,
  PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_RULE_V1,
  PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1,
  PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_VERSION_V1,
  buildPublicAuditTrackerIdentifierBeforeChoiceLegalConsequenceV1,
  evaluatePublicAuditTrackerIdentifierBeforeChoiceFindingsV1,
  type PublicAuditFactGroupV2,
  type PublicAuditFindingV1,
  type PublicAuditPublishedEvidenceV1,
  type PublicAuditPublishedLegalConsequenceV1,
  type PublicAuditSourceV1,
} from "@desarrolloseguro/core";

/**
 * Hallazgos legales acreditados de la regla `tracker_identifier_transmitted_before_choice_v1` (C3b-2) sobre las filas
 * publicadas de la medición sin cookies antes de elegir. Especificación:
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md
 *
 * Solo evalúa; no mide ni publica. Sin medición `measured` o sin proveedores devuelve listas vacías.
 */
export type PublicAuditTrackerIdentifierBeforeChoiceLegalFindingsV2 = {
  findings: PublicAuditFindingV1[];
  factGroups: PublicAuditFactGroupV2[];
  legalConsequences: PublicAuditPublishedLegalConsequenceV1[];
  sources: PublicAuditSourceV1[];
};

export function evaluatePublicAuditTrackerIdentifierBeforeChoiceLegalFindingsV2(
  identifierEvidence: readonly PublicAuditPublishedEvidenceV1[],
  createId: () => string,
): PublicAuditTrackerIdentifierBeforeChoiceLegalFindingsV2 {
  const findings = evaluatePublicAuditTrackerIdentifierBeforeChoiceFindingsV1(identifierEvidence, () => createId());
  if (findings.length === 0) return { findings: [], factGroups: [], legalConsequences: [], sources: [] };
  return {
    findings,
    factGroups: findings.map((finding) => ({
      factGroupRef: `tracker-identifier-before-choice-${finding.findingId}`,
      causalRuleRef: PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_RULE_V1,
      findingIds: [finding.findingId],
      evidenceRefs: finding.evidenceRefs,
    })),
    legalConsequences: findings.map(({ findingId }) => buildPublicAuditTrackerIdentifierBeforeChoiceLegalConsequenceV1(findingId)),
    sources: [legalSourceV2()],
  };
}

function legalSourceV2(): PublicAuditSourceV1 {
  const source = PUBLIC_AUDIT_SOURCES_V2.sources.find(({ sourceRef, version }) =>
    sourceRef === PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1 && version === PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_VERSION_V1);
  if (!source) throw new Error("public_audit_tracker_storage_legal_source_missing");
  return { ...source };
}
