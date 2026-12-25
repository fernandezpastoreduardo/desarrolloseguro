export const PUBLIC_AUDIT_V2_REPORT_READER = Symbol("PUBLIC_AUDIT_V2_REPORT_READER");

export const PUBLIC_AUDIT_V2_PRIVATE_REVIEW_READER = Symbol("PUBLIC_AUDIT_V2_PRIVATE_REVIEW_READER");

export type PublicAuditV2PrivateReviewReader = {
  readLatestSummary(): Promise<unknown | null>;
};

export type PublicAuditV2ReportReader = {
  readReportAggregate(reportId: string): Promise<unknown | null>;
  readHistory(hostname: string, limit: number): Promise<unknown[]>;
};
