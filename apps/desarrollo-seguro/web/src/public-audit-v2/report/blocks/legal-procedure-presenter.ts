import type { PublicAuditReport } from "../report-block.js";

/**
 * «Normativa y procedimiento» se pinta con hallazgos jurídicos acreditados (el bloque común es su contenido). La API no
 * sirve `legalConsequences` (AMT2), así que no puede depender de ese campo.
 */
export function selectLegalProcedure(report: PublicAuditReport): PublicAuditReport | null {
  const accredited = report.findings.some(({ status, classification }) => status === "accredited" && classification === "legal");
  return accredited || (report.legalConsequences?.length ?? 0) > 0 ? report : null;
}
