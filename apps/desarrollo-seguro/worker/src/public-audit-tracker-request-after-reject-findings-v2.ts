import {
  PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_RULE_V1,
  evaluatePublicAuditTrackerRequestAfterRejectFindingsV1,
  type PublicAuditFactGroupV2,
  type PublicAuditFindingV1,
  type PublicAuditRunV2,
} from "@desarrolloseguro/core";

/**
 * Hallazgos candidatos (pendientes de revisión jurídica) de la regla `tracker_request_after_reject_v1`: peticiones a
 * proveedores de rastreo medidas tras rechazar. Un proveedor con peticiones completadas produce
 * `tracking_request_after_reject`; uno sin completadas, pero con intentos (fallidos, bloqueados o pendientes), produce
 * `tracking_request_attempt_after_reject`. No tienen precepto, consecuencia legal ni fuente, y no afectan a la nota.
 * Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-tracker-request-after-reject.md
 *
 * Solo evalúa; no mide ni publica. Sin filas que cualifiquen devuelve listas vacías.
 */
export type PublicAuditTrackerRequestAfterRejectFindingsV2 = {
  findings: PublicAuditFindingV1[];
  factGroups: PublicAuditFactGroupV2[];
};

export function evaluatePublicAuditTrackerRequestAfterRejectFindingsV2(
  run: Pick<PublicAuditRunV2, "deterministicMeasurements">,
  createId: () => string,
): PublicAuditTrackerRequestAfterRejectFindingsV2 {
  const findings = evaluatePublicAuditTrackerRequestAfterRejectFindingsV1(run, () => createId());
  return {
    findings,
    factGroups: findings.map((finding) => ({
      factGroupRef: `tracker-request-after-reject-${finding.findingId}`,
      causalRuleRef: PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_RULE_V1,
      findingIds: [finding.findingId],
      evidenceRefs: finding.evidenceRefs,
    })),
  };
}
