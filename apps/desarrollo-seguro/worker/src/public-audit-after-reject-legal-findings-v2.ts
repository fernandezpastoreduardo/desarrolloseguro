import {
  PUBLIC_AUDIT_SOURCES_V2,
  PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1,
  PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_VERSION_V1,
  PUBLIC_AUDIT_TRACKER_STORAGE_AFTER_REJECT_RULE_V1,
  buildPublicAuditTrackerStorageAfterRejectLegalConsequenceV1,
  evaluatePublicAuditTrackerStorageAfterRejectFindingsV1,
  type PublicAuditFactGroupV2,
  type PublicAuditFindingV1,
  type PublicAuditPublishedLegalConsequenceV1,
  type PublicAuditRunV2,
  type PublicAuditSourceV1,
} from "@desarrolloseguro/core";

/**
 * Hallazgos legales acreditados de la regla `tracker_storage_after_reject_v1` (rechazo, fase `rejected`) sobre un run
 * medido. Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-legal-tracker-after-reject.md
 *
 * Solo evalúa; no mide ni publica. Sin hallazgos devuelve listas vacías.
 */
export type PublicAuditAfterRejectLegalFindingsV2 = {
  findings: PublicAuditFindingV1[];
  factGroups: PublicAuditFactGroupV2[];
  legalConsequences: PublicAuditPublishedLegalConsequenceV1[];
  /** Fuente legal que citan las consecuencias; idéntica a la de la regla A. */
  sources: PublicAuditSourceV1[];
};

export function evaluatePublicAuditAfterRejectLegalFindingsV2(
  run: Pick<PublicAuditRunV2, "deterministicMeasurements">,
  createId: () => string,
): PublicAuditAfterRejectLegalFindingsV2 {
  const findings = evaluatePublicAuditTrackerStorageAfterRejectFindingsV1(run, () => createId());
  if (findings.length === 0) return { findings: [], factGroups: [], legalConsequences: [], sources: [] };
  return {
    findings,
    factGroups: findings.map((finding) => ({
      factGroupRef: `tracker-storage-after-reject-${finding.findingId}`,
      causalRuleRef: PUBLIC_AUDIT_TRACKER_STORAGE_AFTER_REJECT_RULE_V1,
      findingIds: [finding.findingId],
      evidenceRefs: finding.evidenceRefs,
    })),
    legalConsequences: findings.map(({ findingId }) => buildPublicAuditTrackerStorageAfterRejectLegalConsequenceV1(findingId)),
    sources: [legalSourceV2()],
  };
}

function legalSourceV2(): PublicAuditSourceV1 {
  const source = PUBLIC_AUDIT_SOURCES_V2.sources.find(({ sourceRef, version }) =>
    sourceRef === PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1 && version === PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_VERSION_V1);
  if (!source) throw new Error("public_audit_tracker_storage_legal_source_missing");
  return { ...source };
}
