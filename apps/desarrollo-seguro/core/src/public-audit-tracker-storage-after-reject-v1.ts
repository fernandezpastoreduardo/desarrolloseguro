import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";
import { recognizedNonNecessaryTrackerProviderIdV1 } from "./public-audit-tracker-storage-before-choice-v1.js";
import { PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1 } from "./public-audit-tracker-storage-legal-basis-v1.js";

/**
 * Regla `tracker_storage_after_reject_v1`: cookie o almacenamiento web de seguimiento reconocido por el catálogo
 * curado, medido en la fase `rejected` (checkpoint `after_action`, rama `reject`). Clon adaptado de la regla A.
 * Dos códigos por proveedor: `persists` si la misma identidad ya estaba en `before_consent` de la rama `reject`,
 * `appears` si no. Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-legal-tracker-after-reject.md
 */
export const PUBLIC_AUDIT_TRACKER_STORAGE_AFTER_REJECT_RULE_V1 = "tracker_storage_after_reject_v1" as const;
export const PUBLIC_AUDIT_TRACKER_STORAGE_PERSISTS_AFTER_REJECT_FINDING_CODE_V1 = "tracking_storage_persists_after_reject" as const;
export const PUBLIC_AUDIT_TRACKER_STORAGE_APPEARS_AFTER_REJECT_FINDING_CODE_V1 = "tracking_storage_appears_after_reject" as const;
/** Orden de los códigos dentro de un mismo proveedor: primero persistencia, después aparición. */
export const PUBLIC_AUDIT_TRACKER_STORAGE_AFTER_REJECT_FINDING_CODES_V1 = [
  PUBLIC_AUDIT_TRACKER_STORAGE_PERSISTS_AFTER_REJECT_FINDING_CODE_V1,
  PUBLIC_AUDIT_TRACKER_STORAGE_APPEARS_AFTER_REJECT_FINDING_CODE_V1,
] as const;

export type PublicAuditTrackerStorageAfterRejectFindingCodeV1 =
  (typeof PUBLIC_AUDIT_TRACKER_STORAGE_AFTER_REJECT_FINDING_CODES_V1)[number];

type MeasuredEvidenceV1 = PublicAuditRunV2["deterministicMeasurements"]["evidence"][number];

export type PublicAuditTrackerStorageAfterRejectGroupV1 = {
  findingCode: PublicAuditTrackerStorageAfterRejectFindingCodeV1;
  providerId: string;
  /** Filas `rejected` del proveedor y, para `persists`, sus filas `before_consent` equivalentes de la rama `reject`. */
  evidenceRefs: string[];
};

/** Identidad de una fila de almacenamiento: tipo, nombre y hostname. Null para cualquier otro tipo de fila. */
function storageIdentityV1(evidence: MeasuredEvidenceV1): string | null {
  if (evidence.kind === "cookie") return `cookie\u0000${evidence.hostname}\u0000${evidence.name}`;
  if (evidence.kind === "web_storage") {
    return `web_storage\u0000${evidence.hostname}\u0000${evidence.storageKind}\u0000${evidence.keyName}`;
  }
  return null;
}

/**
 * Groups the qualifying `rejected` rows by provider and code, in provider order. A row whose identity was already
 * measured before the choice in the `reject` branch is `persists`; otherwise it is `appears`.
 */
export function collectPublicAuditTrackerStorageAfterRejectGroupsV1(
  run: Pick<PublicAuditRunV2, "deterministicMeasurements">,
): PublicAuditTrackerStorageAfterRejectGroupV1[] {
  const evidence = run.deterministicMeasurements.evidence;
  const beforeRejectRefsByIdentity = new Map<string, string[]>();
  for (const row of evidence) {
    if (row.kind === "transport_http_homepage" || row.kind === "transport_hsts_policy") continue;
    if (row.phase !== "before_consent" || row.checkpoint !== "initial" || row.branch !== "reject") continue;
    const identity = storageIdentityV1(row);
    if (identity === null) continue;
    pushUnique(beforeRejectRefsByIdentity, identity, row.evidenceRef);
  }
  const groups = new Map<string, PublicAuditTrackerStorageAfterRejectGroupV1>();
  for (const row of evidence) {
    if (row.phase !== "rejected" || row.checkpoint !== "after_action" || row.branch !== "reject") continue;
    const providerId = recognizedNonNecessaryTrackerProviderIdV1(row);
    const identity = storageIdentityV1(row);
    if (providerId === null || identity === null) continue;
    const beforeRefs = beforeRejectRefsByIdentity.get(identity);
    const findingCode = beforeRefs === undefined
      ? PUBLIC_AUDIT_TRACKER_STORAGE_APPEARS_AFTER_REJECT_FINDING_CODE_V1
      : PUBLIC_AUDIT_TRACKER_STORAGE_PERSISTS_AFTER_REJECT_FINDING_CODE_V1;
    const key = `${providerId}\u0000${findingCode}`;
    const group = groups.get(key) ?? { findingCode, providerId, evidenceRefs: [] };
    pushUniqueRef(group.evidenceRefs, row.evidenceRef);
    for (const ref of beforeRefs ?? []) pushUniqueRef(group.evidenceRefs, ref);
    groups.set(key, group);
  }
  return [...groups.values()].sort((left, right) =>
    compareText(left.providerId, right.providerId) ||
    PUBLIC_AUDIT_TRACKER_STORAGE_AFTER_REJECT_FINDING_CODES_V1.indexOf(left.findingCode) -
      PUBLIC_AUDIT_TRACKER_STORAGE_AFTER_REJECT_FINDING_CODES_V1.indexOf(right.findingCode));
}

/** Builds the accredited legal finding for one (code, provider) group. Same legal basis and severity as rule A. */
export function buildPublicAuditTrackerStorageAfterRejectFindingV1(
  findingId: string,
  findingCode: PublicAuditTrackerStorageAfterRejectFindingCodeV1,
  evidenceRefs: readonly string[],
): PublicAuditFindingV1 {
  return {
    findingId,
    findingCode,
    classification: "legal",
    phase: "rejected",
    status: "accredited",
    severity: "grave",
    certainty: "confirmed",
    evidenceRefs: [...evidenceRefs],
    sourceRefs: [PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1],
    legalBasisRefs: [PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1],
  };
}

/** One accredited legal finding per (code, provider) group; `findingIdFor` supplies each identifier. */
export function evaluatePublicAuditTrackerStorageAfterRejectFindingsV1(
  run: Pick<PublicAuditRunV2, "deterministicMeasurements">,
  findingIdFor: (group: PublicAuditTrackerStorageAfterRejectGroupV1) => string,
): PublicAuditFindingV1[] {
  return collectPublicAuditTrackerStorageAfterRejectGroupsV1(run).map((group) =>
    buildPublicAuditTrackerStorageAfterRejectFindingV1(findingIdFor(group), group.findingCode, group.evidenceRefs));
}

function pushUnique(map: Map<string, string[]>, key: string, ref: string): void {
  const refs = map.get(key) ?? [];
  pushUniqueRef(refs, ref);
  map.set(key, refs);
}

function pushUniqueRef(refs: string[], ref: string): void {
  if (!refs.includes(ref)) refs.push(ref);
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
