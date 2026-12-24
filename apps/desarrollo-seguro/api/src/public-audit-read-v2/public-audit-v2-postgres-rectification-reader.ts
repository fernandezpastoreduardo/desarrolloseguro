import type { Pool } from "pg";
import type { PublicAuditV2Rectification, PublicAuditV2RectificationReader } from "./public-audit-v2-read.tokens.js";

type RectificationRow = { reviewed_at: unknown; element_kind: unknown; finding_code: unknown };

export class PostgresPublicAuditV2RectificationReader implements PublicAuditV2RectificationReader {
  constructor(private readonly pool: Pick<Pool, "query">) {}

  async readRectifications(reportId: string): Promise<PublicAuditV2Rectification[]> {
    const result = await this.pool.query<RectificationRow>(
      "SELECT * FROM public.ds_read_public_audit_report_rectifications_v1($1::uuid)",
      [reportId],
    );
    return result.rows.map(projectRow);
  }
}

function projectRow({ reviewed_at, element_kind, finding_code }: RectificationRow): PublicAuditV2Rectification {
  if (!(reviewed_at instanceof Date) || !Number.isFinite(reviewed_at.getTime())) invalidRow();
  const reviewedAt = reviewed_at.toISOString();
  if ((element_kind === "finding" || element_kind === "finding_classification") && typeof finding_code === "string") {
    return { reviewedAt, element: { kind: element_kind, findingCode: finding_code } };
  }
  if (finding_code !== null) invalidRow();
  if (element_kind === "score") return { reviewedAt, element: { kind: "score" } };
  if (element_kind === null) return { reviewedAt, element: null };
  invalidRow();
}

function invalidRow(): never {
  throw new Error("public_audit_v2_rectification_row_invalid");
}
