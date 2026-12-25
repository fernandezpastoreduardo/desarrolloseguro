/**
 * Dimensión de rendimiento de la nota V3 (T5c, spec de dimensiones, «Capa 1: dimensiones»).
 *
 * Su valor sale de las puntuaciones `scan-performance-v1` de las filas de rendimiento del informe. No tiene penalizaciones
 * de grupos. Con las dos filas medidas (móvil y escritorio), la dimensión es la media redondeada de ambas puntuaciones.
 * Si alguna fila no está medida por completo (`measured_partial`, `not_measured_budget` o `not_measured_failed`), la
 * dimensión no se evalúa (`not_evaluated`):
 * no se sustituye por la otra medición ni se penaliza (decisión 7).
 */
import type { PublicAuditPerformanceMeasurementV1 } from "./public-audit-performance-measurement-v1.js";
import type { DimensionState } from "./public-audit-rubric-v3-score.js";

const INVALID = "public_audit_performance_dimension_v3_invalid";

export function performanceDimensionV3(rows: readonly PublicAuditPerformanceMeasurementV1[]): DimensionState {
  const mobile = rows.filter((row) => row.profile === "mobile");
  const desktop = rows.filter((row) => row.profile === "desktop");
  if (rows.length !== 2 || mobile.length !== 1 || desktop.length !== 1) throw new Error(INVALID);
  const [mobileRow, desktopRow] = [mobile[0], desktop[0]];
  if (mobileRow === undefined || desktopRow === undefined) throw new Error(INVALID);
  if (mobileRow.status !== "measured" || desktopRow.status !== "measured") return { status: "not_evaluated" };
  return { status: "scored", score: Math.round((mobileRow.score + desktopRow.score) / 2) };
}
