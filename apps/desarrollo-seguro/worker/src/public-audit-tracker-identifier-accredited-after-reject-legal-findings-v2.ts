import {
  PUBLIC_AUDIT_SOURCES_V2,
  PUBLIC_AUDIT_TRACKER_IDENTIFIER_ACCREDITED_AFTER_REJECT_RULE_V1,
  PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1,
  PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_VERSION_V1,
  buildPublicAuditTrackerIdentifierAccreditedAfterRejectLegalConsequenceV1,
  evaluatePublicAuditTrackerIdentifierAccreditedAfterRejectFindingsV1,
  type PublicAuditFactGroupV2,
  type PublicAuditFindingV1,
  type PublicAuditPublishedEvidenceV1,
  type PublicAuditPublishedLegalConsequenceV1,
  type PublicAuditSourceV1,
} from "@desarrolloseguro/core";

/**
 * Hallazgos legales ACREDITADOS de transmisión de identificador TRAS RECHAZAR (`tracker_identifier_accredited_after_reject_v1`):
 * proveedores de la fase `rejected` cuya prueba «almacenado» (sola o con la misma huella en «repetido») se completó. Mismo
 * tratamiento y misma fuente LSSI 22.2 que el hallazgo antes de elegir; sin acumulación de cuantías. Solo lee las filas
 * publicadas de la medición sin cookies de la fase `rejected`; nunca lee valores. Especificación:
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md («Variante tras rechazar»).
 */
export type PublicAuditTrackerIdentifierAccreditedAfterRejectLegalFindingsV2 = {
  findings: PublicAuditFindingV1[];
  factGroups: PublicAuditFactGroupV2[];
  legalConsequences: PublicAuditPublishedLegalConsequenceV1[];
  sources: PublicAuditSourceV1[];
};

export function evaluatePublicAuditTrackerIdentifierAccreditedAfterRejectLegalFindingsV2(
  identifierEvidence: readonly PublicAuditPublishedEvidenceV1[],
  createId: () => string,
): PublicAuditTrackerIdentifierAccreditedAfterRejectLegalFindingsV2 {
  const findings = evaluatePublicAuditTrackerIdentifierAccreditedAfterRejectFindingsV1(identifierEvidence, () => createId());
  if (findings.length === 0) return { findings: [], factGroups: [], legalConsequences: [], sources: [] };
  return {
    findings,
    factGroups: findings.map((finding) => ({
      factGroupRef: `tracker-identifier-accredited-after-reject-${finding.findingId}`,
      causalRuleRef: PUBLIC_AUDIT_TRACKER_IDENTIFIER_ACCREDITED_AFTER_REJECT_RULE_V1,
      findingIds: [finding.findingId],
      evidenceRefs: finding.evidenceRefs,
    })),
    legalConsequences: findings.map(({ findingId }) => buildPublicAuditTrackerIdentifierAccreditedAfterRejectLegalConsequenceV1(findingId)),
    sources: [legalSourceV2()],
  };
}

function legalSourceV2(): PublicAuditSourceV1 {
  const source = PUBLIC_AUDIT_SOURCES_V2.sources.find(({ sourceRef, version }) =>
    sourceRef === PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1 && version === PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_VERSION_V1);
  if (!source) throw new Error("public_audit_tracker_identifier_legal_source_missing");
  return { ...source };
}
