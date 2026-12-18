import type { PublicAuditPublishedLegalConsequenceV1 } from "./public-audit-published-report-legal-v1.js";
import { buildPublicAuditTrackerStorageLegalConsequenceV1 } from "./public-audit-tracker-storage-legal-basis-v1.js";

/**
 * Conducta publicada de la regla `tracker_identifier_transmitted_before_choice_v1`. Su base legal (LSSI art. 22.2,
 * tipificación 38.4.g, máximo de 30.000 € según art. 39, AEPD según art. 43.1) es la de la regla A. El texto público
 * es PROVISIONAL hasta la revisión jurídica (ver la especificación C3b-2).
 */
export const PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_CONDUCT_CODE_V1 = "tracker_identifier_transmitted" as const;

/** Reutiliza las provisiones de la regla A y solo cambia la conducta publicada. */
export function buildPublicAuditTrackerIdentifierBeforeChoiceLegalConsequenceV1(
  findingId: string,
): PublicAuditPublishedLegalConsequenceV1 {
  return {
    ...buildPublicAuditTrackerStorageLegalConsequenceV1(findingId),
    conductCode: PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_CONDUCT_CODE_V1,
  };
}
