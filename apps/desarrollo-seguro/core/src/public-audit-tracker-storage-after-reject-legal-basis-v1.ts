import type { PublicAuditPublishedLegalConsequenceV1 } from "./public-audit-published-report-legal-v1.js";
import { buildPublicAuditTrackerStorageLegalConsequenceV1 } from "./public-audit-tracker-storage-legal-basis-v1.js";

/**
 * Conducta publicada de la regla posterior al rechazo. Su base legal (LSSI art. 22.2, tipificación 38.4.g,
 * máximo de 30.000 € según art. 39, AEPD según art. 43.1) es la de la regla A. Revisión jurídica de interpretación y redacción concluida el 2026-12-18; la acreditación técnica
 * sigue condicionada por el dictamen (agentic-guidelines/desarrollo-seguro/public-audit-v2-legal-tracker-after-reject.md).
 */
export const PUBLIC_AUDIT_TRACKER_STORAGE_AFTER_REJECT_CONDUCT_CODE_V1 = "tracker_storage_after_reject" as const;

/** Reutiliza las provisiones de la regla A y solo cambia la conducta publicada. */
export function buildPublicAuditTrackerStorageAfterRejectLegalConsequenceV1(
  findingId: string,
): PublicAuditPublishedLegalConsequenceV1 {
  return {
    ...buildPublicAuditTrackerStorageLegalConsequenceV1(findingId),
    conductCode: PUBLIC_AUDIT_TRACKER_STORAGE_AFTER_REJECT_CONDUCT_CODE_V1,
  };
}
