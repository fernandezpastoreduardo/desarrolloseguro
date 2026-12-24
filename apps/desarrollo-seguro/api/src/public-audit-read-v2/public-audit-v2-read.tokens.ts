export const PUBLIC_AUDIT_V2_REPORT_READER = Symbol("PUBLIC_AUDIT_V2_REPORT_READER");

export type PublicAuditV2ReportReader = {
  readReportAggregate(reportId: string): Promise<unknown | null>;
  readHistory(hostname: string, limit: number): Promise<unknown[]>;
};

/** Una marca de rectificación. `element: null` si el elemento afectado no está determinado. */
export type PublicAuditV2Rectification = {
  reviewedAt: string;
  element:
    | { kind: "finding" | "finding_classification"; findingCode: string }
    | { kind: "score" }
    | null;
};

export const PUBLIC_AUDIT_V2_RECTIFICATION_READER = Symbol("PUBLIC_AUDIT_V2_RECTIFICATION_READER");

export interface PublicAuditV2RectificationReader {
  /** Historial de marcas en orden de revisión; vacío si el informe no está anotado. */
  readRectifications(reportId: string): Promise<PublicAuditV2Rectification[]>;
}
