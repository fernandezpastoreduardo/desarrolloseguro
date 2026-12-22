// Punto de entrada del paquete del informe: lo que solo hace falta cuando se muestra un informe
// (la vista y el validador del contrato público). Las demás vistas V2 no lo descargan al arrancar.
export { PublicAuditReportView } from "./public-audit-report.js";
export { parsePublicAuditPublicReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
