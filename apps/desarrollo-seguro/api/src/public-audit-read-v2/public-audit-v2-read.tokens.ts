export const PUBLIC_AUDIT_V2_REPORT_READER = Symbol("PUBLIC_AUDIT_V2_REPORT_READER");

export type PublicAuditV2ReportReader = {
  readReportAggregate(reportId: string): Promise<unknown | null>;
  readHistory(hostname: string, limit: number): Promise<unknown[]>;
  readReportSummary(reportId: string): Promise<unknown | null>;
};
