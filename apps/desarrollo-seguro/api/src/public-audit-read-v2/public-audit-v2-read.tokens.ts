export const PUBLIC_AUDIT_V2_REPORT_READER = Symbol("PUBLIC_AUDIT_V2_REPORT_READER");

export type PublicAuditV2ReportReader = {
  readReportAggregate(reportId: string): Promise<unknown | null>;
  readHistory(hostname: string, limit: number): Promise<unknown[]>;
};

export interface PublicAuditV2RectificationReader {
  /** Fecha de la marca de rectificación, o `null` si el informe no está anotado. */
  readAnnotatedAt(reportId: string): Promise<string | null>;
}
