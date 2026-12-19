import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";
import { measuredIdentifierTransmissionsBeforeChoiceV1 } from "./public-audit-identifier-before-choice-rows-v1.js";
import type { PublicAuditPublishedEvidenceV1 } from "./public-audit-published-report-evidence-v1.js";

/**
 * Regla `tracker_identifier_candidate_before_choice_v1` (C3b-2): una transmisión de un valor del navegador a un proveedor
 * del catálogo, medida sin cookies antes de elegir, que solo cumple la prueba «repetido», genera un hallazgo CANDIDATO.
 * No es acreditado: no tiene precepto, consecuencia legal ni efecto en el resumen o en la nota.
 *
 * Las pruebas «almacenado» y «ambas» se acreditan con `tracker_identifier_before_choice_v1` (módulo hermano), así que
 * cada transmisión cae en exactamente una de las dos reglas y ningún proveedor tiene a la vez candidato y acreditado.
 * Solo cuenta con una prueba «repetido» completada en la medición de la fase (`completedProofs`). Opera sobre la evidencia
 * publicada y nunca lee valores ni huellas.
 * Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md (C3b-2).
 */
export const PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_BEFORE_CHOICE_RULE_V1 = "tracker_identifier_candidate_before_choice_v1" as const;
export const PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_FINDING_CODES_V1 = {
  repeated: "tracking_identifier_candidate_repeated",
} as const;
export type PublicAuditTrackerIdentifierCandidateFindingCodeV1 =
  (typeof PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_FINDING_CODES_V1)[keyof typeof PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_FINDING_CODES_V1];
/** Certeza fija de un candidato: nunca alcanza «confirmada». */
export const PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_CERTAINTY_V1 = "possible" as const;

export type PublicAuditTrackerIdentifierCandidateGroupV1 = {
  providerId: string;
  proof: "repeated";
  findingCode: PublicAuditTrackerIdentifierCandidateFindingCodeV1;
  /** Fila `identifier_transmission` del proveedor y fila `identifier_measurement` medida de la misma fase. */
  evidenceRefs: string[];
};

/**
 * Agrupa las transmisiones de proveedores no exentos cuya prueba es solo «repetido», en el orden publicado. Sin una única
 * medición `measured` en `before_consent` no hay grupos.
 */
export function collectPublicAuditTrackerIdentifierCandidateGroupsV1(
  evidence: readonly PublicAuditPublishedEvidenceV1[],
): PublicAuditTrackerIdentifierCandidateGroupV1[] {
  const measured = measuredIdentifierTransmissionsBeforeChoiceV1(evidence);
  if (measured === null) return [];
  return measured.transmissions
    .filter((row) => row.proof === "repeated")
    .map((row) => ({
      providerId: row.providerId,
      proof: "repeated",
      findingCode: PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_FINDING_CODES_V1.repeated,
      evidenceRefs: [row.evidenceRef, measured.measurementRef],
    }));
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
