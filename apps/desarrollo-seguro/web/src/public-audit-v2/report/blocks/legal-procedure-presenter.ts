import type { PublicAuditReport } from "../report-block.js";
import { selectLegalFindings } from "./legal-findings-presenter.js";

/**
 * «Alcance jurídico y metodología» acompaña a todo hallazgo jurídico acreditado: la API no sirve `legalConsequences`
 * (AMT2), así que no puede depender solo de ellas.
 */
export function selectLegalProcedure(report: PublicAuditReport): PublicAuditReport | null {
  return (report.legalConsequences?.length ?? 0) > 0 || selectLegalFindings(report) !== null ? report : null;
}
