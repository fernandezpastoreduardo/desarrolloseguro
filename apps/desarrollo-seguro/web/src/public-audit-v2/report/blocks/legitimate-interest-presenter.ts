import type { PublicAuditPublishedLegitimateInterestOptionsV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import type { PublicAuditReport } from "../report-block.js";

export type LegitimateInterestModel = PublicAuditPublishedLegitimateInterestOptionsV2;

/** Presentador puro: `null` si el informe no trae el campo (informes anteriores o bandera apagada). Título y texto, literales. */
export function selectLegitimateInterestOptions(report: PublicAuditReport): LegitimateInterestModel | null {
  if (report.policyVersion !== "public-audit-published-report-v2") return null;
  return report.legitimateInterestOptions ?? null;
}
