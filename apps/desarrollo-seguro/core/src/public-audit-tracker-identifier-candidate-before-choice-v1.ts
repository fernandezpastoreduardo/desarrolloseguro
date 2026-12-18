import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import type { PublicAuditIdentifierProofV1 } from "./public-audit-identifier-transmission-v1.js";
import type { PublicAuditPublishedEvidenceV1 } from "./public-audit-published-report-evidence-v1.js";
import { PUBLIC_AUDIT_TRACKER_STORAGE_EXEMPTION_CANDIDATE_PROVIDERS_V1 } from "./public-audit-tracker-storage-before-choice-v1.js";

/**
 * Regla `tracker_identifier_candidate_before_choice_v1` (C3b-2, rehecha): una transmisión de un valor del navegador a
 * un proveedor del catálogo, medida sin cookies antes de elegir, genera un hallazgo CANDIDATO. No es acreditado:
 * no tiene precepto, consecuencia legal ni efecto en el resumen o en la nota. Sus tres códigos siguen la prueba
 * observada (`stored`, `repeated` o `both`). Solo cuenta con la medición en estado `measured`.
 *
 * Opera sobre la evidencia publicada (filas `identifier_measurement` e `identifier_transmission` de `before_consent`),
 * que es la misma que valida la causalidad. Nunca lee valores ni huellas. Especificación:
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md (C3b-2).
 */
export const PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_BEFORE_CHOICE_RULE_V1 = "tracker_identifier_candidate_before_choice_v1" as const;
export const PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_FINDING_CODES_V1 = {
  stored: "tracking_identifier_candidate_stored",
  repeated: "tracking_identifier_candidate_repeated",
  both: "tracking_identifier_candidate_both",
} as const satisfies Record<PublicAuditIdentifierProofV1, string>;
export type PublicAuditTrackerIdentifierCandidateFindingCodeV1 =
  (typeof PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_FINDING_CODES_V1)[PublicAuditIdentifierProofV1];
/** Certeza fija de un candidato: nunca alcanza «confirmada». */
export const PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_CERTAINTY_V1 = "possible" as const;

export type PublicAuditTrackerIdentifierCandidateGroupV1 = {
  providerId: string;
  proof: PublicAuditIdentifierProofV1;
  findingCode: PublicAuditTrackerIdentifierCandidateFindingCodeV1;
  /** Fila `identifier_transmission` del proveedor y fila `identifier_measurement` medida de la misma fase. */
  evidenceRefs: string[];
};

/**
 * Agrupa las filas de transmisión de proveedores no exentos, en el orden publicado. Sin una única medición `measured`
 * en `before_consent` no hay grupos: el estado no medido nunca produce candidato.
 */
export function collectPublicAuditTrackerIdentifierCandidateGroupsV1(
  evidence: readonly PublicAuditPublishedEvidenceV1[],
): PublicAuditTrackerIdentifierCandidateGroupV1[] {
  const measurements = evidence.filter((row) => row.type === "identifier_measurement" && row.phase === "before_consent");
  if (measurements.length !== 1) return [];
  const measurement = measurements[0]!;
  if (measurement.type !== "identifier_measurement" || measurement.status !== "measured") return [];
  const exempt = PUBLIC_AUDIT_TRACKER_STORAGE_EXEMPTION_CANDIDATE_PROVIDERS_V1 as readonly string[];
  const groups: PublicAuditTrackerIdentifierCandidateGroupV1[] = [];
  for (const row of evidence) {
    if (row.type !== "identifier_transmission" || row.phase !== "before_consent" || exempt.includes(row.providerId)) continue;
    groups.push({
      providerId: row.providerId,
      proof: row.proof,
      findingCode: PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_FINDING_CODES_V1[row.proof],
      evidenceRefs: [row.evidenceRef, measurement.evidenceRef],
    });
  }
  return groups;
}

/** Builds the candidate finding for one provider: no legal basis, no source, no consequence, certainty possible. */
export function buildPublicAuditTrackerIdentifierCandidateFindingV1(
  findingId: string,
  findingCode: PublicAuditTrackerIdentifierCandidateFindingCodeV1,
  evidenceRefs: readonly string[],
): PublicAuditFindingV1 {
  return {
    findingId,
    findingCode,
    classification: "legal",
    phase: "before_consent",
    status: "candidate",
    severity: "grave",
    certainty: PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_CERTAINTY_V1,
    evidenceRefs: [...evidenceRefs],
    sourceRefs: [],
    legalBasisRefs: [],
  };
}

/** One candidate finding per provider that qualifies; `findingIdFor` supplies each identifier. */
export function evaluatePublicAuditTrackerIdentifierCandidateFindingsV1(
  evidence: readonly PublicAuditPublishedEvidenceV1[],
  findingIdFor: (group: PublicAuditTrackerIdentifierCandidateGroupV1) => string,
): PublicAuditFindingV1[] {
  return collectPublicAuditTrackerIdentifierCandidateGroupsV1(evidence).map((group) =>
    buildPublicAuditTrackerIdentifierCandidateFindingV1(findingIdFor(group), group.findingCode, group.evidenceRefs));
}
