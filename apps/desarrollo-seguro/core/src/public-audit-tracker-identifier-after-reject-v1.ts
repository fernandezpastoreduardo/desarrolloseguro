import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";
import { trackerRequestAfterRejectProviderIdV1 } from "./public-audit-tracker-request-after-reject-v1.js";

/**
 * Regla `tracker_identifier_after_reject_v1`: petición a un host de un proveedor curado de rastreo (analítica,
 * publicidad, mapas de calor o redes sociales) medida tras la acción de rechazo, cuya URL incluía un parámetro
 * identificador de usuario o de cliente (`hasIdentifierParam`). Hermana del paso 4: mismo criterio de cualificación
 * y, además, el parámetro con valor no vacío. Es un hallazgo candidato: sin precepto, sin multa, sin organismo y sin
 * consecuencia legal. Su texto se revisó jurídicamente el 2026-12-18. Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-tracker-identifier-after-reject.md
 */
export const PUBLIC_AUDIT_TRACKER_IDENTIFIER_AFTER_REJECT_RULE_V1 = "tracker_identifier_after_reject_v1" as const;
export const PUBLIC_AUDIT_TRACKER_IDENTIFIER_AFTER_REJECT_FINDING_CODE_V1 = "tracking_identifier_request_after_reject" as const;
/** Certeza fija de un candidato: la base legal no está definida, así que nunca alcanza «confirmada». */
export const PUBLIC_AUDIT_TRACKER_IDENTIFIER_AFTER_REJECT_CERTAINTY_V1 = "possible" as const;

type MeasuredEvidenceV1 = PublicAuditRunV2["deterministicMeasurements"]["evidence"][number];

export type PublicAuditTrackerIdentifierAfterRejectGroupV1 = {
  providerId: string;
  /** Filas `third_party_request` con identificador del proveedor, en orden de medición, sin duplicados. */
  evidenceRefs: string[];
};

/** Groups the qualifying `rejected` request rows that carry an identifier parameter by provider, in provider order. */
export function collectPublicAuditTrackerIdentifierAfterRejectGroupsV1(
  run: Pick<PublicAuditRunV2, "deterministicMeasurements">,
): PublicAuditTrackerIdentifierAfterRejectGroupV1[] {
  const byProvider = new Map<string, string[]>();
  for (const evidence of run.deterministicMeasurements.evidence) {
    const providerId = trackerIdentifierAfterRejectProviderIdV1(evidence);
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
 * Returns the curated provider of a measured row that qualifies for the request rule (same criteria as
 * `tracker_request_after_reject_v1`), was completed (an identifier is not transmitted when the request was not
 * effected) and whose URL carried an identifier parameter, or null.
 */
function trackerIdentifierAfterRejectProviderIdV1(evidence: MeasuredEvidenceV1): string | null {
  if (evidence.kind !== "third_party_request" || evidence.outcome !== "completed" || evidence.hasIdentifierParam !== true) {
    return null;
  }
  return trackerRequestAfterRejectProviderIdV1(evidence);
}

/** Builds the candidate finding for one provider's identifier rows: legal classification, no legal basis, no consequence. */
export function buildPublicAuditTrackerIdentifierAfterRejectFindingV1(
  findingId: string,
  evidenceRefs: readonly string[],
): PublicAuditFindingV1 {
  return {
    findingId,
    findingCode: PUBLIC_AUDIT_TRACKER_IDENTIFIER_AFTER_REJECT_FINDING_CODE_V1,
    classification: "legal",
    phase: "rejected",
    status: "candidate",
    severity: "grave",
    certainty: PUBLIC_AUDIT_TRACKER_IDENTIFIER_AFTER_REJECT_CERTAINTY_V1,
    evidenceRefs: [...evidenceRefs],
    sourceRefs: [],
    legalBasisRefs: [],
  };
}

/** One candidate finding per provider that has identifier rows; `findingIdFor` supplies each identifier. */
export function evaluatePublicAuditTrackerIdentifierAfterRejectFindingsV1(
  run: Pick<PublicAuditRunV2, "deterministicMeasurements">,
  findingIdFor: (group: PublicAuditTrackerIdentifierAfterRejectGroupV1) => string,
): PublicAuditFindingV1[] {
  return collectPublicAuditTrackerIdentifierAfterRejectGroupsV1(run).map((group) =>
    buildPublicAuditTrackerIdentifierAfterRejectFindingV1(findingIdFor(group), group.evidenceRefs));
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
