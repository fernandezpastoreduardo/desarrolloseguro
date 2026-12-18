import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";
import { recognizedNonNecessaryProviderIdForRecognitionV1 } from "./public-audit-tracker-storage-before-choice-v1.js";

/**
 * Regla `tracker_request_after_reject_v1`: petición a un host de un proveedor curado de rastreo (analítica, publicidad,
 * mapas de calor o redes sociales), medida tras la acción de rechazo (fase `rejected`, checkpoint `after_action`, rama
 * `reject`). Es un hallazgo candidato: sin precepto, sin multa, sin organismo y sin consecuencia legal. Su texto se
 * revisó jurídicamente el 2026-12-18. Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-tracker-request-after-reject.md
 */
export const PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_RULE_V1 = "tracker_request_after_reject_v1" as const;
export const PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_FINDING_CODE_V1 = "tracking_request_after_reject" as const;
/** Certeza fija de un candidato: la base legal no está definida, así que nunca alcanza «confirmada». */
export const PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_CERTAINTY_V1 = "possible" as const;

type MeasuredEvidenceV1 = PublicAuditRunV2["deterministicMeasurements"]["evidence"][number];

export type PublicAuditTrackerRequestAfterRejectGroupV1 = {
  providerId: string;
  /** Filas `third_party_request` del proveedor que cualifican, en orden de medición, sin duplicados. */
  evidenceRefs: string[];
};

/** Groups the qualifying `rejected` request rows by provider, in provider order. */
export function collectPublicAuditTrackerRequestAfterRejectGroupsV1(
  run: Pick<PublicAuditRunV2, "deterministicMeasurements">,
): PublicAuditTrackerRequestAfterRejectGroupV1[] {
  const byProvider = new Map<string, string[]>();
  for (const evidence of run.deterministicMeasurements.evidence) {
    const providerId = trackerRequestAfterRejectProviderIdV1(evidence);
    if (providerId === null) continue;
    const refs = byProvider.get(providerId) ?? [];
    if (!refs.includes(evidence.evidenceRef)) refs.push(evidence.evidenceRef);
    byProvider.set(providerId, refs);
  }
  return [...byProvider.keys()].sort(compareText).map((providerId) => ({
    providerId,
    evidenceRefs: [...byProvider.get(providerId)!],
  }));
}

/**
 * Returns the curated provider a measured row attributes to a non-necessary purpose after rejecting, or null. Only
 * `third_party_request` rows of `rejected`/`after_action` in the `reject` branch qualify; cookies and storage belong to
 * rule `tracker_storage_after_reject_v1`.
 */
export function trackerRequestAfterRejectProviderIdV1(evidence: MeasuredEvidenceV1): string | null {
  if (evidence.kind !== "third_party_request") return null;
  if (evidence.phase !== "rejected" || evidence.checkpoint !== "after_action" || evidence.branch !== "reject") return null;
  return recognizedNonNecessaryProviderIdForRecognitionV1(evidence.recognition);
}

/** Builds the candidate finding for one provider's rows: legal classification, no legal basis, no consequence. */
export function buildPublicAuditTrackerRequestAfterRejectFindingV1(
  findingId: string,
  evidenceRefs: readonly string[],
): PublicAuditFindingV1 {
  return {
    findingId,
    findingCode: PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_FINDING_CODE_V1,
    classification: "legal",
    phase: "rejected",
    status: "candidate",
    severity: "grave",
    certainty: PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_CERTAINTY_V1,
    evidenceRefs: [...evidenceRefs],
    sourceRefs: [],
    legalBasisRefs: [],
  };
}

/** One candidate finding per provider that qualifies; `findingIdFor` supplies each identifier. */
export function evaluatePublicAuditTrackerRequestAfterRejectFindingsV1(
  run: Pick<PublicAuditRunV2, "deterministicMeasurements">,
  findingIdFor: (group: PublicAuditTrackerRequestAfterRejectGroupV1) => string,
): PublicAuditFindingV1[] {
  return collectPublicAuditTrackerRequestAfterRejectGroupsV1(run).map((group) =>
    buildPublicAuditTrackerRequestAfterRejectFindingV1(findingIdFor(group), group.evidenceRefs));
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
