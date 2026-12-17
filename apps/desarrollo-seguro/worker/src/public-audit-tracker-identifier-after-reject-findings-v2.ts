import {
  PUBLIC_AUDIT_TRACKER_IDENTIFIER_AFTER_REJECT_RULE_V1,
  evaluatePublicAuditTrackerIdentifierAfterRejectFindingsV1,
  type PublicAuditFactGroupV2,
  type PublicAuditFindingV1,
  type PublicAuditRunV2,
} from "@desarrolloseguro/core";

/**
 * Hallazgos candidatos (pendientes de revisión jurídica) de la regla `tracker_identifier_after_reject_v1`: peticiones
 * con identificador a proveedores de rastreo medidas tras rechazar. No tienen precepto, consecuencia legal ni fuente,
 * y no afectan a la nota. Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-tracker-identifier-after-reject.md
 *
 * Solo evalúa; no mide ni publica. Sin filas que cualifiquen devuelve listas vacías.
 */
export type PublicAuditTrackerIdentifierAfterRejectFindingsV2 = {
  findings: PublicAuditFindingV1[];
  factGroups: PublicAuditFactGroupV2[];
};

export function evaluatePublicAuditTrackerIdentifierAfterRejectFindingsV2(
  run: Pick<PublicAuditRunV2, "deterministicMeasurements">,
  createId: () => string,
): PublicAuditTrackerIdentifierAfterRejectFindingsV2 {
  const findings = evaluatePublicAuditTrackerIdentifierAfterRejectFindingsV1(run, () => createId());
  return {
    findings,
    factGroups: findings.map((finding) => ({
      factGroupRef: `tracker-identifier-after-reject-${finding.findingId}`,
      causalRuleRef: PUBLIC_AUDIT_TRACKER_IDENTIFIER_AFTER_REJECT_RULE_V1,
      findingIds: [finding.findingId],
      evidenceRefs: finding.evidenceRefs,
    })),
  };
}
