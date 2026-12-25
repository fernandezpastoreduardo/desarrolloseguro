import type { PublicAuditReport } from "../report-block.js";

/** «Alcance jurídico y metodología» solo se pinta si el informe trae consecuencias legales (el bloque común es su contenido). */
export function selectLegalProcedure(report: PublicAuditReport): PublicAuditReport | null {
  return (report.legalConsequences?.length ?? 0) > 0 ? report : null;
}
