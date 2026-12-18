import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import type { PublicAuditIdentifierProofV1 } from "./public-audit-identifier-transmission-v1.js";
import type { PublicAuditPublishedEvidenceV1 } from "./public-audit-published-report-evidence-v1.js";
import { PUBLIC_AUDIT_TRACKER_STORAGE_EXEMPTION_CANDIDATE_PROVIDERS_V1 } from "./public-audit-tracker-storage-before-choice-v1.js";
import { PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1 } from "./public-audit-tracker-storage-legal-basis-v1.js";

/**
 * Regla `tracker_identifier_transmitted_before_choice_v1` (C3b-2): un identificador del terminal, medido sin cookies
 * antes de elegir, se transmitió con una prueba «almacenado», «repetido» o ambas a un proveedor del catálogo.
 * Un hallazgo legal acreditado por proveedor. Solo cuenta con la medición en estado `measured`: con
 * `not_measured_budget` o `not_measured_failed` no hay hallazgo, aunque haya filas de proveedor.
 *
 * Opera sobre la evidencia publicada (filas `identifier_measurement` e `identifier_transmission` de `before_consent`),
 * que es la misma que valida la causalidad. Nunca lee valores ni huellas. Especificación:
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md (C3b-2).
 */
export const PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_RULE_V1 = "tracker_identifier_transmitted_before_choice_v1" as const;
export const PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_FINDING_CODE_V1 = "tracking_identifier_transmitted_before_choice" as const;

export type PublicAuditTrackerIdentifierBeforeChoiceGroupV1 = {
  providerId: string;
  proof: PublicAuditIdentifierProofV1;
  /** Fila `identifier_transmission` del proveedor y fila `identifier_measurement` medida de la misma fase. */
  evidenceRefs: string[];
};

/**
 * Agrupa las filas de transmisión de proveedores no exentos, en el orden publicado. Sin una única medición
 * `measured` en `before_consent` no hay grupos: el estado no medido nunca produce hallazgo.
 */
export function collectPublicAuditTrackerIdentifierBeforeChoiceGroupsV1(
  evidence: readonly PublicAuditPublishedEvidenceV1[],
): PublicAuditTrackerIdentifierBeforeChoiceGroupV1[] {
  const measurements = evidence.filter((row) => row.type === "identifier_measurement" && row.phase === "before_consent");
  if (measurements.length !== 1) return [];
  const measurement = measurements[0]!;
  if (measurement.type !== "identifier_measurement" || measurement.status !== "measured") return [];
  const exempt = PUBLIC_AUDIT_TRACKER_STORAGE_EXEMPTION_CANDIDATE_PROVIDERS_V1 as readonly string[];
  const groups: PublicAuditTrackerIdentifierBeforeChoiceGroupV1[] = [];
  for (const row of evidence) {
    if (row.type !== "identifier_transmission" || row.phase !== "before_consent" || exempt.includes(row.providerId)) continue;
    groups.push({ providerId: row.providerId, proof: row.proof, evidenceRefs: [row.evidenceRef, measurement.evidenceRef] });
  }
  return groups;
}

/** Builds the accredited legal finding for one provider's transmission row and its measurement row. */
export function buildPublicAuditTrackerIdentifierBeforeChoiceFindingV1(
  findingId: string,
  evidenceRefs: readonly string[],
): PublicAuditFindingV1 {
  return {
    findingId,
    findingCode: PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_FINDING_CODE_V1,
    classification: "legal",
    phase: "before_consent",
    status: "accredited",
    severity: "grave",
    certainty: "confirmed",
    evidenceRefs: [...evidenceRefs],
    sourceRefs: [PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1],
    legalBasisRefs: [PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1],
  };
}

/** One accredited legal finding per provider that qualifies; `findingIdFor` supplies each identifier. */
export function evaluatePublicAuditTrackerIdentifierBeforeChoiceFindingsV1(
  evidence: readonly PublicAuditPublishedEvidenceV1[],
  findingIdFor: (group: PublicAuditTrackerIdentifierBeforeChoiceGroupV1) => string,
): PublicAuditFindingV1[] {
  return collectPublicAuditTrackerIdentifierBeforeChoiceGroupsV1(evidence).map((group) =>
    buildPublicAuditTrackerIdentifierBeforeChoiceFindingV1(findingIdFor(group), group.evidenceRefs));
}
