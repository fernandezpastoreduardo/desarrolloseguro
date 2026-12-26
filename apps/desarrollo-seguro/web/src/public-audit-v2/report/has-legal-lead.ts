import type { PublicAuditReport } from "./report-block.js";
import { withoutInconclusiveBeforeChoice } from "./blocks/inconclusive-before-choice.js";

/** ¿Habrá tarjetas jurídicas arriba? Sirve para reservar su sitio mientras cargan los bloques. */
export function hasLegalLead(report: PublicAuditReport): boolean {
  return withoutInconclusiveBeforeChoice(report).findings.some(({ status, classification }) => status === "accredited" && classification === "legal");
}
