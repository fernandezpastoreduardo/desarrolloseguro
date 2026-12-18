import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";
import { recognizedNonNecessaryProviderIdForRecognitionV1 } from "./public-audit-tracker-storage-before-choice-v1.js";

/**
 * Regla `tracker_request_after_reject_v1`: petición a un host de un proveedor curado de rastreo (analítica, publicidad,
 * mapas de calor o redes sociales), medida tras la acción de rechazo (fase `rejected`, checkpoint `after_action`, rama
 * `reject`). Es un hallazgo candidato: sin precepto, sin multa, sin organismo y sin consecuencia legal. Su texto se
 * revisó jurídicamente el 2026-12-18. Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-tracker-request-after-reject.md
 *
 * Por proveedor, la regla distingue el resultado de la petición: si alguna se completó, el hallazgo es
 * `tracking_request_after_reject` y cita solo las completadas; si ninguna se completó, pero hubo intentos (`failed`,
 * `blocked` o `pending`), el hallazgo es `tracking_request_attempt_after_reject`. Nunca aparecen ambos para un proveedor.
 */
export const PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_RULE_V1 = "tracker_request_after_reject_v1" as const;
export const PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_FINDING_CODE_V1 = "tracking_request_after_reject" as const;
export const PUBLIC_AUDIT_TRACKER_REQUEST_ATTEMPT_AFTER_REJECT_FINDING_CODE_V1 = "tracking_request_attempt_after_reject" as const;
/** Certeza fija de un candidato: la base legal no está definida, así que nunca alcanza «confirmada». */
export const PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_CERTAINTY_V1 = "possible" as const;

type MeasuredEvidenceV1 = PublicAuditRunV2["deterministicMeasurements"]["evidence"][number];

/** `completed`: al menos una petición se efectuó. `attempt`: ninguna se efectuó, pero hubo intentos. */
export type PublicAuditTrackerRequestAfterRejectKindV1 = "completed" | "attempt";

export type PublicAuditTrackerRequestAfterRejectGroupV1 = {
  providerId: string;
  kind: PublicAuditTrackerRequestAfterRejectKindV1;
  /** Filas `third_party_request` del proveedor que cualifican para su `kind`, en orden de medición, sin duplicados. */
  evidenceRefs: string[];
};

type ProviderRowsV1 = { completed: string[]; attempt: string[] };

/**
 * Groups the qualifying `rejected` request rows by provider, in provider order. Each provider yields exactly one group:
 * `completed` when any of its requests was completed (citing only those), otherwise `attempt` (citing its failed,
 * blocked or pending rows).
 */
export function collectPublicAuditTrackerRequestAfterRejectGroupsV1(
  run: Pick<PublicAuditRunV2, "deterministicMeasurements">,
): PublicAuditTrackerRequestAfterRejectGroupV1[] {
  const byProvider = new Map<string, ProviderRowsV1>();
  for (const evidence of run.deterministicMeasurements.evidence) {
    const providerId = trackerRequestAfterRejectProviderIdV1(evidence);
    if (providerId === null || evidence.kind !== "third_party_request") continue;
    const rows = byProvider.get(providerId) ?? { completed: [], attempt: [] };
    pushUnique(evidence.outcome === "completed" ? rows.completed : rows.attempt, evidence.evidenceRef);
    byProvider.set(providerId, rows);
  }
  return [...byProvider.keys()].sort(compareText).map((providerId) => {
    const rows = byProvider.get(providerId)!;
    return rows.completed.length > 0
      ? { providerId, kind: "completed", evidenceRefs: [...rows.completed] }
      : { providerId, kind: "attempt", evidenceRefs: [...rows.attempt] };
  });
}

/**
 * Returns the curated provider a measured row attributes to a non-necessary purpose after rejecting, or null. Only
 * `third_party_request` rows of `rejected`/`after_action` in the `reject` branch qualify, whatever their outcome;
 * cookies and storage belong to rule `tracker_storage_after_reject_v1`.
 */
export function trackerRequestAfterRejectProviderIdV1(evidence: MeasuredEvidenceV1): string | null {
  if (evidence.kind !== "third_party_request") return null;
  if (evidence.phase !== "rejected" || evidence.checkpoint !== "after_action" || evidence.branch !== "reject") return null;
  return recognizedNonNecessaryProviderIdForRecognitionV1(evidence.recognition);
}

/** Finding code for a group: the completed code when a request was completed, the attempt code otherwise. */
export function publicAuditTrackerRequestAfterRejectFindingCodeV1(
  kind: PublicAuditTrackerRequestAfterRejectKindV1,
): typeof PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_FINDING_CODE_V1 | typeof PUBLIC_AUDIT_TRACKER_REQUEST_ATTEMPT_AFTER_REJECT_FINDING_CODE_V1 {
  return kind === "completed"
    ? PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_FINDING_CODE_V1
    : PUBLIC_AUDIT_TRACKER_REQUEST_ATTEMPT_AFTER_REJECT_FINDING_CODE_V1;
}

/** Builds the candidate finding for one provider's group: legal classification, no legal basis, no consequence. */
export function buildPublicAuditTrackerRequestAfterRejectFindingV1(
  findingId: string,
  group: Pick<PublicAuditTrackerRequestAfterRejectGroupV1, "kind" | "evidenceRefs">,
): PublicAuditFindingV1 {
  return {
    findingId,
    findingCode: publicAuditTrackerRequestAfterRejectFindingCodeV1(group.kind),
    classification: "legal",
    phase: "rejected",
    status: "candidate",
    severity: "grave",
    certainty: PUBLIC_AUDIT_TRACKER_REQUEST_AFTER_REJECT_CERTAINTY_V1,
    evidenceRefs: [...group.evidenceRefs],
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
    buildPublicAuditTrackerRequestAfterRejectFindingV1(findingIdFor(group), group));
}

function pushUnique(refs: string[], ref: string): void {
  if (!refs.includes(ref)) refs.push(ref);
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
