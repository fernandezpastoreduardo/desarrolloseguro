export const PUBLIC_AUDIT_V2_REPORT_READER = Symbol("PUBLIC_AUDIT_V2_REPORT_READER");

export type PublicAuditV2ReportReader = {
  readReportAggregate(reportId: string): Promise<unknown | null>;
  readSuperseded(reportId: string): Promise<boolean>;
  readHistory(hostname: string, limit: number): Promise<unknown[]>;
  readReportSummary(reportId: string): Promise<unknown | null>;
};

/**
 * Una anotación. `element: null` si el elemento no está determinado. `siteChange` es un cambio posterior del sitio,
 * que no es un error del informe y no señala elemento.
 */
export type PublicAuditV2Rectification = {
  reviewedAt: string;
  element:
    | { kind: "finding" | "finding_classification"; findingCode: string }
    | { kind: "score" }
    | null;
  siteChange: boolean;
};

export const PUBLIC_AUDIT_V2_RECTIFICATION_READER = Symbol("PUBLIC_AUDIT_V2_RECTIFICATION_READER");

export interface PublicAuditV2RectificationReader {
  /** Historial de marcas en orden de revisión; vacío si el informe no está anotado. */
  readRectifications(reportId: string): Promise<PublicAuditV2Rectification[]>;
}
