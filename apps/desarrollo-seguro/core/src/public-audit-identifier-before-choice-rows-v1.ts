import type { PublicAuditPublishedEvidenceV1 } from "./public-audit-published-report-evidence-v1.js";
import { isIdentifierProofAllowedV1 } from "./public-audit-identifier-transmission-v1.js";
import { PUBLIC_AUDIT_TRACKER_STORAGE_EXEMPTION_CANDIDATE_PROVIDERS_V1 } from "./public-audit-tracker-storage-before-choice-v1.js";

type IdentifierTransmissionRowV1 = Extract<PublicAuditPublishedEvidenceV1, { type: "identifier_transmission" }>;

/** Fases en las que la medición sin cookies puede publicarse: antes de elegir y tras rechazar (checkpoint `after_action`). */
export type IdentifierMeasuredPhaseV1 = "before_consent" | "rejected";

/**
 * Filas de la medición sin cookies (C3b-1) de UNA fase que sostienen las reglas de identificador (candidatas y
 * acreditadas). Devuelve la medición de esa fase (exactamente una) y sus transmisiones de proveedores no exentos. El
 * estado global no decide por sí solo: cada transmisión ya lleva una prueba que `completedProofs` confirma como
 * completada (p. ej. «almacenado» completada con «repetido» no medida sigue acreditando). Nunca lee valores ni huellas.
 */
export function measuredIdentifierTransmissionsInPhaseV1(
  evidence: readonly PublicAuditPublishedEvidenceV1[],
  phase: IdentifierMeasuredPhaseV1,
): { measurementRef: string; transmissions: IdentifierTransmissionRowV1[] } | null {
  const measurements = evidence.filter((row) => row.type === "identifier_measurement" && row.phase === phase);
  if (measurements.length !== 1) return null;
  const measurement = measurements[0]!;
  if (measurement.type !== "identifier_measurement") return null;
  const exempt = PUBLIC_AUDIT_TRACKER_STORAGE_EXEMPTION_CANDIDATE_PROVIDERS_V1 as readonly string[];
  // Defensa en profundidad: una transmisión cuya prueba no está completada no puede sostener ningún hallazgo.
  const transmissions = evidence.filter((row): row is IdentifierTransmissionRowV1 =>
    row.type === "identifier_transmission" && row.phase === phase && !exempt.includes(row.providerId) &&
    isIdentifierProofAllowedV1(measurement.completedProofs, row.proof));
  return { measurementRef: measurement.evidenceRef, transmissions };
}

/** Atajo de la fase antes de elegir. */
export function measuredIdentifierTransmissionsBeforeChoiceV1(
  evidence: readonly PublicAuditPublishedEvidenceV1[],
): { measurementRef: string; transmissions: IdentifierTransmissionRowV1[] } | null {
  return measuredIdentifierTransmissionsInPhaseV1(evidence, "before_consent");
}
