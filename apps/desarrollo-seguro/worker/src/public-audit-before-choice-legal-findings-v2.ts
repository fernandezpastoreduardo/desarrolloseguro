import {
  PUBLIC_AUDIT_SOURCES_V2,
  PUBLIC_AUDIT_TRACKER_STORAGE_BEFORE_CHOICE_RULE_V1,
  PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1,
  PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_VERSION_V1,
  buildPublicAuditTrackerStorageLegalConsequenceV1,
  evaluatePublicAuditTrackerStorageBeforeChoiceFindingsV1,
  type PublicAuditFactGroupV2,
  type PublicAuditFindingV1,
  type PublicAuditPublishedLegalConsequenceV1,
  type PublicAuditRunV2,
  type PublicAuditSourceV1,
} from "@desarrolloseguro/core";

/**
 * Hallazgos legales acreditados de la regla A (`tracker_storage_before_choice_v1`) sobre un run medido.
 * Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-legal-tracker-findings.md
 *
 * Solo evalúa; no mide ni publica. Sin hallazgos devuelve listas vacías, y entonces el informe no cita fuentes
 * legales ni cambia su resumen.
 */
export type PublicAuditBeforeChoiceLegalFindingsV2 = {
  findings: PublicAuditFindingV1[];
  factGroups: PublicAuditFactGroupV2[];
  legalConsequences: PublicAuditPublishedLegalConsequenceV1[];
  /** Fuente legal que citan las consecuencias; el run y el informe deben declararla idéntica. */
  sources: PublicAuditSourceV1[];
};

export function evaluatePublicAuditBeforeChoiceLegalFindingsV2(
  run: Pick<PublicAuditRunV2, "deterministicMeasurements">,
  createId: () => string,
): PublicAuditBeforeChoiceLegalFindingsV2 {
  const findings = evaluatePublicAuditTrackerStorageBeforeChoiceFindingsV1(run, () => createId());
  if (findings.length === 0) return { findings: [], factGroups: [], legalConsequences: [], sources: [] };
  return {
    findings,
    factGroups: findings.map((finding) => ({
      factGroupRef: `tracker-storage-before-choice-${finding.findingId}`,
      causalRuleRef: PUBLIC_AUDIT_TRACKER_STORAGE_BEFORE_CHOICE_RULE_V1,
      findingIds: [finding.findingId],
      evidenceRefs: finding.evidenceRefs,
    })),
    legalConsequences: findings.map(({ findingId }) => buildPublicAuditTrackerStorageLegalConsequenceV1(findingId)),
    sources: [legalSourceV2()],
  };
}

function legalSourceV2(): PublicAuditSourceV1 {
  const source = PUBLIC_AUDIT_SOURCES_V2.sources.find(({ sourceRef, version }) =>
    sourceRef === PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1 && version === PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_VERSION_V1);
  if (!source) throw new Error("public_audit_tracker_storage_legal_source_missing");
  return { ...source };
}
