export const PUBLIC_AUDIT_V2_REPORT_READER = Symbol("PUBLIC_AUDIT_V2_REPORT_READER");

export type PublicAuditV2ReportReader = {
  readReportAggregate(reportId: string): Promise<unknown | null>;
  readHistory(hostname: string, limit: number): Promise<unknown[]>;
};

/** Booleano: publica los campos que los parsers anteriores rechazan (`DS_PUBLIC_AUDIT_V2_PROVISIONAL_FIELDS_ENABLED`). */
export const PUBLIC_AUDIT_V2_PROVISIONAL_FIELDS = Symbol("PUBLIC_AUDIT_V2_PROVISIONAL_FIELDS");
