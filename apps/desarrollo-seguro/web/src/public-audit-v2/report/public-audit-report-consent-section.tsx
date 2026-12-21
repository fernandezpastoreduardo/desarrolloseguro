import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { ConsentJourneyBlock } from "./blocks/consent-journey-block.js";

/** Punto de entrada del registro: el recorrido vive en `blocks/consent-journey-*`. */
export function PublicAuditReportConsentSection({ report }: { report: PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2 }) {
  return <ConsentJourneyBlock report={report} />;
}
