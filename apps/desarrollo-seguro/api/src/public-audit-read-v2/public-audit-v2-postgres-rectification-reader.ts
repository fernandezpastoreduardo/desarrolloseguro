import type { Pool } from "pg";
import type { PublicAuditV2RectificationReader } from "./public-audit-v2-read.tokens.js";

export class PostgresPublicAuditV2RectificationReader implements PublicAuditV2RectificationReader {
  constructor(private readonly pool: Pick<Pool, "query">) {}

  async readAnnotatedAt(reportId: string): Promise<string | null> {
    const result = await this.pool.query<{ annotated_at: unknown }>(
      "SELECT public.ds_read_public_audit_report_rectification_v1($1::uuid) AS annotated_at",
      [reportId],
    );
    const annotatedAt = result.rows[0]?.annotated_at;
    if (annotatedAt === null) return null;
    if (!(annotatedAt instanceof Date) || !Number.isFinite(annotatedAt.getTime())) {
      throw new Error("public_audit_v2_rectification_row_invalid");
    }
    return annotatedAt.toISOString();
  }
}
