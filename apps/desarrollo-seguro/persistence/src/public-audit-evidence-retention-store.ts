import type { Pool } from "pg";

/** Fila del registro de retención tal como la devuelve `ds_read_public_audit_evidence_retention_v1` (instantes ISO UTC). */
export type PublicAuditEvidenceRetentionRowV1 = {
  runId: string;
  evidenceRef: string;
  reportId: string | null;
  clase: "candidato_publicado" | "acreditado_publicado" | null;
  publishedAt: string | null;
  withdrawnAt: string | null;
  holdStatus: "active" | "lifted" | null;
  holdPlacedAt: string | null;
  holdLiftedAt: string | null;
  holdReason: string | null;
  /** Fecha AAAA-MM-DD de la revisión jurídica que autoriza el levantamiento. */
  holdLegalReviewDate: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const READ_SQL = "SELECT * FROM public.ds_read_public_audit_evidence_retention_v1($1, $2)";

/**
 * Acceso a las operaciones auditadas del registro de retención (migración 095).
 * Cada método es una única llamada a una función SECURITY DEFINER; las escrituras no se hacen con SQL directo.
 */
export class PostgresPublicAuditEvidenceRetentionStore {
  constructor(private readonly pool: Pick<Pool, "query">) {}

  async read(runId: string, evidenceRef: string): Promise<PublicAuditEvidenceRetentionRowV1 | null> {
    assertReference(runId, evidenceRef);
    const result = await this.pool.query<Record<string, unknown>>(READ_SQL, [runId, evidenceRef]);
    if (result.rows.length === 0) return null;
    if (result.rows.length !== 1) throw new Error("public_audit_evidence_retention_read_invalid");
    return parseRow(result.rows[0]);
  }

  async withdraw(runId: string, evidenceRef: string): Promise<void> {
    assertReference(runId, evidenceRef);
    await this.pool.query("SELECT public.ds_withdraw_public_audit_evidence_v1($1, $2)", [runId, evidenceRef]);
  }

  async placeHold(runId: string, evidenceRef: string): Promise<void> {
    assertReference(runId, evidenceRef);
    await this.pool.query("SELECT public.ds_place_public_audit_evidence_hold_v1($1, $2)", [runId, evidenceRef]);
  }

  async liftHold(
    runId: string,
    evidenceRef: string,
    input: { reason: string; legalReviewDate: string },
  ): Promise<void> {
    assertReference(runId, evidenceRef);
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(input.legalReviewDate)) throw new Error("public_audit_evidence_retention_invalid");
    await this.pool.query(
      "SELECT public.ds_lift_public_audit_evidence_hold_v1($1, $2, $3, $4::date)",
      [runId, evidenceRef, input.reason, input.legalReviewDate],
    );
  }
}

function assertReference(runId: string, evidenceRef: string): void {
  if (!UUID.test(runId) || !UUID.test(evidenceRef)) throw new Error("public_audit_evidence_retention_invalid");
}

function parseRow(row: Record<string, unknown>): PublicAuditEvidenceRetentionRowV1 {
  const text = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));
  const clase = text(row.clase);
  const holdStatus = text(row.hold_status);
  if (typeof row.run_id !== "string" || typeof row.evidence_ref !== "string") {
    throw new Error("public_audit_evidence_retention_read_invalid");
  }
  if (clase !== null && clase !== "candidato_publicado" && clase !== "acreditado_publicado") {
    throw new Error("public_audit_evidence_retention_read_invalid");
  }
  if (holdStatus !== null && holdStatus !== "active" && holdStatus !== "lifted") {
    throw new Error("public_audit_evidence_retention_read_invalid");
  }
  return {
    runId: row.run_id,
    evidenceRef: row.evidence_ref,
    reportId: text(row.report_id),
    clase,
    publishedAt: text(row.published_at),
    withdrawnAt: text(row.withdrawn_at),
    holdStatus,
    holdPlacedAt: text(row.hold_placed_at),
    holdLiftedAt: text(row.hold_lifted_at),
    holdReason: text(row.hold_reason),
    holdLegalReviewDate: text(row.hold_legal_review_date),
  };
}
