import type { PublicAuditReport } from "./report-block.js";

export function getScoreReasonLabel(
  reason: PublicAuditReport["score"]["reasonCodes"][number] | undefined,
  observationStatus: PublicAuditReport["coverage"]["essentialObservationStatus"],
): string {
  if (reason === "essential_observation_incomplete") {
    return observationStatus === "failed"
      ? "Fallaron observaciones esenciales; la cifra no está suficientemente fundamentada."
      : "Faltan observaciones esenciales; la cifra no está suficientemente fundamentada.";
  }
  if (reason === "required_evidence_missing") return "Falta evidencia necesaria para fundamentar la cifra.";
  if (reason === "evidence_uncertain") return "La evidencia disponible no permite fundamentar una cifra con suficiente certeza.";
  if (reason === "source_unavailable") return "No estuvo disponible una fuente necesaria para calcular la cifra.";
  if (reason === "assessment_incomplete") return "La evaluación quedó incompleta y no permite fundamentar una cifra.";
  return observationStatus === "failed"
    ? "Fallaron observaciones esenciales; la cifra no está suficientemente fundamentada."
    : observationStatus === "incomplete"
      ? "Faltan observaciones esenciales; la cifra no está suficientemente fundamentada."
      : "La evidencia disponible no permite fundamentar una cifra.";
}
