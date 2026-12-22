import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { ACCESSIBILITY_CASES } from "./report/blocks/accessibility-fixtures.js";
import { PERFORMANCE_CASES } from "./report/blocks/performance-fixtures.js";
import { publicAuditReportV2Fixture } from "./report/public-audit-report-test-fixture.js";

/**
 * Informe que sirve el laboratorio Lighthouse (`scripts/fixtures/public-audit-v2-report.json`): el fixture
 * `browser-state` más los dos perfiles medidos de rendimiento y las incidencias de accesibilidad, para que el
 * laboratorio mida el coste real de los bloques registrados (F1b y F2). Cada fila de rendimiento cita una evidencia del informe.
 */
export function lighthouseReportFixture(): PublicAuditPublishedReportV2 {
  const base = publicAuditReportV2Fixture("browser-state");
  const refs = base.evidence.map(({ evidenceRef }) => evidenceRef);
  return {
    ...base,
    performanceMeasurements: PERFORMANCE_CASES.both().map((row, index) => ({ ...row, evidenceRef: refs[index] ?? refs[0]! })),
    accessibilityMeasurements: ACCESSIBILITY_CASES.issues(),
  };
}
