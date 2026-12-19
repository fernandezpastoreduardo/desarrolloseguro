import type { PublicAuditPerformanceMeasurementV1, PublicAuditPublishedEvidenceV1 } from "@desarrolloseguro/core";

/**
 * Evidencia publicada de las filas de rendimiento (tarea 7b). Una fila `performance_measurement` por perfil, con la
 * misma `evidenceRef` y el mismo `observedAt` que su fila del informe, para que `evidenceRef` exista en la evidencia.
 * Fase `before_consent`: la etapa mide la portada sin interactuar. Solo perfil y estado: sin URLs ni valores.
 */
export function performanceEvidenceOf(rows: readonly PublicAuditPerformanceMeasurementV1[]): PublicAuditPublishedEvidenceV1[] {
  return rows.map((row) => ({
    evidenceRef: row.evidenceRef,
    phase: "before_consent",
    observedAt: row.observedAt,
    type: "performance_measurement",
    profile: row.profile,
    status: row.status,
  }));
}
