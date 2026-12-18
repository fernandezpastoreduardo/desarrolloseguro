import type { PublicAuditPublishedEvidenceV1 } from "./public-audit-published-report-evidence-v1.js";
import { PUBLIC_AUDIT_TRACKER_STORAGE_EXEMPTION_CANDIDATE_PROVIDERS_V1 } from "./public-audit-tracker-storage-before-choice-v1.js";

type IdentifierTransmissionRowV1 = Extract<PublicAuditPublishedEvidenceV1, { type: "identifier_transmission" }>;

/**
 * Filas de la medición sin cookies antes de elegir (C3b-1) que sostienen las reglas de identificador antes de elegir
 * (candidata `tracker_identifier_candidate_before_choice_v1` y acreditada `tracker_identifier_before_choice_v1`).
 * Devuelve la medición `measured` y sus transmisiones de proveedores no exentos, o `null` si no hay exactamente una
 * medición `measured` en `before_consent`: el estado no medido nunca produce hallazgos. Nunca lee valores ni huellas.
 */
export function measuredIdentifierTransmissionsBeforeChoiceV1(
  evidence: readonly PublicAuditPublishedEvidenceV1[],
): { measurementRef: string; transmissions: IdentifierTransmissionRowV1[] } | null {
  const measurements = evidence.filter((row) => row.type === "identifier_measurement" && row.phase === "before_consent");
  if (measurements.length !== 1) return null;
  const measurement = measurements[0]!;
  if (measurement.type !== "identifier_measurement" || measurement.status !== "measured") return null;
  const exempt = PUBLIC_AUDIT_TRACKER_STORAGE_EXEMPTION_CANDIDATE_PROVIDERS_V1 as readonly string[];
  const transmissions = evidence.filter((row): row is IdentifierTransmissionRowV1 =>
    row.type === "identifier_transmission" && row.phase === "before_consent" && !exempt.includes(row.providerId));
  return { measurementRef: measurement.evidenceRef, transmissions };
}
