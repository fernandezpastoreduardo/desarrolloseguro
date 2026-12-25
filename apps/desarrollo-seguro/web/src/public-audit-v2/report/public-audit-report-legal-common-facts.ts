import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { measurementObservedAt } from "./public-audit-report-measurement-date.js";

type PublicAuditReport = PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2;

/**
 * Datos del bloque común «Alcance jurídico y metodología». Solo usa campos ya publicados en el informe:
 * - fecha: `observedAt` más temprano de las evidencias citadas por los hallazgos legales; si no existe, `completedAt`
 *   de la auditoría, marcado como tal (`source: "audit_completion"`). Nunca se inventa una fecha.
 * - metodología: `deterministicRulesVersion` (reglas) y `rubricVersion` (rúbrica).
 * - referencias: `evidenceRefs` de los hallazgos de clasificación legal, sin repetir.
 */
export type LegalReportCommonFacts = {
  observation: { instant: string; source: "evidence" | "audit_completion" } | null;
  methodology: { rulesVersion: string; rubricVersion: string };
  evidenceRefs: string[];
};

export function getLegalReportCommonFacts(report: PublicAuditReport): LegalReportCommonFacts {
  const evidenceRefs = [...new Set(
    report.findings
      .filter(({ classification }) => classification === "legal")
      .flatMap(({ evidenceRefs: refs }) => refs),
  )];
  const evidenceInstant = measurementObservedAt("evidence" in report ? report.evidence : undefined, evidenceRefs);
  return {
    observation: evidenceInstant !== null
      ? { instant: evidenceInstant, source: "evidence" }
      : report.completedAt ? { instant: report.completedAt, source: "audit_completion" } : null,
    methodology: { rulesVersion: report.deterministicRulesVersion, rubricVersion: report.rubricVersion },
    evidenceRefs,
  };
}
