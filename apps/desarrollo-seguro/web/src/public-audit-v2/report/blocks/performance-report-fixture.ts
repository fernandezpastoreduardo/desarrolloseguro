import type { PublicAuditPerformanceMeasurementV1 } from "@desarrolloseguro/core/public-audit-performance-measurement-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";

/** Informe V2 de prueba con las filas de rendimiento indicadas (sin pasar por el parser). */
export function reportWithPerformance(rows: PublicAuditPerformanceMeasurementV1[]): PublicAuditPublishedReportV2 {
  return { ...publicAuditReportV2Fixture(), performanceMeasurements: rows };
}
