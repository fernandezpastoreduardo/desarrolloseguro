import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { ConnectionSecurityBlock } from "./blocks/connection-security-block.js";

/** Punto de entrada del bloque «Seguridad de la conexión» para el registro de bloques. */
export function PublicAuditReportMeasurementsSection({ report }: { report: PublicAuditPublishedReportV2 }) {
  return <ConnectionSecurityBlock report={report} />;
}
