// Carga diferida del paquete del informe (vista y validador del contrato público). Las demás
// vistas V2 no lo descargan al arrancar; la lectura del informe lo pide a la vez que los datos.
export type PublicAuditReportChunk = typeof import("./public-audit-report-chunk.js");

export function loadPublicAuditReportChunk(): Promise<PublicAuditReportChunk> {
  return import("./public-audit-report-chunk.js");
}
