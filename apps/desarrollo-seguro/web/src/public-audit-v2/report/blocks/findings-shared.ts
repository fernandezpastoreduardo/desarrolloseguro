import { resolvePublicAuditFindingCopyV1 } from "@desarrolloseguro/core/public-audit-published-copy-v1";
import type { PublicAuditReport } from "../report-block.js";
import { measurementObservedAt } from "../public-audit-report-measurement-date.js";

export type ReportFinding = PublicAuditReport["findings"][number];

const LEGAL_FINDING_PREFIX = "Incumplimiento legal acreditado";

/** El copy de algunos códigos ya lleva el prefijo legal; solo se añade cuando falta. */
export function getFindingHeading(classification: string, title: string): string {
  if (classification !== "legal" || title.startsWith(LEGAL_FINDING_PREFIX)) return title;
  return `${LEGAL_FINDING_PREFIX}: ${title}`;
}

export function getFindingTitle(finding: ReportFinding): string {
  return resolvePublicAuditFindingCopyV1(finding.findingCode, finding.acceptedVersions).title;
}

/** Títulos de las fuentes citadas. Se muestran como texto: el informe no tiene anclas internas (D-UI-4). */
export function resolveSourceTitles(report: PublicAuditReport, sourceRefs: readonly string[]): string[] {
  return sourceRefs.flatMap((ref) => report.sources.find(({ sourceRef }) => sourceRef === ref)?.title ?? []);
}

/** Fecha de observación de las filas citadas por el hallazgo; `null` si ninguna la trae. */
export function findingObservedAt(report: PublicAuditReport, finding: ReportFinding): string | null {
  return measurementObservedAt("evidence" in report ? report.evidence : undefined, finding.evidenceRefs);
}
