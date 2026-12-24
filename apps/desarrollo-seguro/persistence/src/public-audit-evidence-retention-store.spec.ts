import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { PostgresPublicAuditEvidenceRetentionStore } from "./public-audit-evidence-retention-store.js";

const RUN_ID = "11111111-1111-4111-8111-111111111111";
const EVIDENCE_REF = "22222222-2222-4222-8222-222222222222";

type QueryMock = ReturnType<typeof vi.fn<(sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>>>;

// Doble mínimo de Pool: registra cada consulta y devuelve las filas indicadas. La lógica bajo prueba es del store.
function poolReturning(rows: Record<string, unknown>[] = []): { pool: Pick<Pool, "query">; query: QueryMock } {
  const query: QueryMock = vi.fn(async () => ({ rows }));
  return { pool: { query } as unknown as Pick<Pool, "query">, query };
}

const CANDIDATE_ROW = {
  run_id: RUN_ID,
  evidence_ref: EVIDENCE_REF,
  report_id: "33333333-3333-4333-8333-333333333333",
  clase: "candidato_publicado",
  published_at: "2026-12-01T10:00:00.000Z",
  withdrawn_at: null,
  hold_status: "active",
  hold_placed_at: "2026-12-02T10:00:00.000Z",
  hold_lifted_at: null,
  hold_reason: "requerimiento",
  hold_legal_review_date: null,
};

describe("PostgresPublicAuditEvidenceRetentionStore (comportamiento del contrato SQL)", () => {
  it("read rechaza identificadores no UUID sin consultar la base", async () => {
    const { pool, query } = poolReturning();
    const store = new PostgresPublicAuditEvidenceRetentionStore(pool);
    await expect(store.read("no-es-uuid", EVIDENCE_REF)).rejects.toThrow("public_audit_evidence_retention_invalid");
    await expect(store.read(RUN_ID, "tampoco")).rejects.toThrow("public_audit_evidence_retention_invalid");
    expect(query).not.toHaveBeenCalled();
  });

  it("read devuelve null cuando la función no encuentra la evidencia", async () => {
    const { pool, query } = poolReturning([]);
    const store = new PostgresPublicAuditEvidenceRetentionStore(pool);
    await expect(store.read(RUN_ID, EVIDENCE_REF)).resolves.toBeNull();
    expect(query).toHaveBeenCalledWith(
      "SELECT * FROM public.ds_read_public_audit_evidence_retention_v1($1, $2)",
      [RUN_ID, EVIDENCE_REF],
    );
  });

  it("read traduce la fila de la función a camelCase y conserva los nulos", async () => {
    const { pool } = poolReturning([CANDIDATE_ROW]);
    const store = new PostgresPublicAuditEvidenceRetentionStore(pool);
    await expect(store.read(RUN_ID, EVIDENCE_REF)).resolves.toEqual({
      runId: RUN_ID,
      evidenceRef: EVIDENCE_REF,
      reportId: "33333333-3333-4333-8333-333333333333",
      clase: "candidato_publicado",
      publishedAt: "2026-12-01T10:00:00.000Z",
      withdrawnAt: null,
      holdStatus: "active",
      holdPlacedAt: "2026-12-02T10:00:00.000Z",
      holdLiftedAt: null,
      holdReason: "requerimiento",
      holdLegalReviewDate: null,
    });
  });

  it("read falla de forma cerrada si la función devuelve más de una fila", async () => {
    const { pool } = poolReturning([CANDIDATE_ROW, { ...CANDIDATE_ROW }]);
    const store = new PostgresPublicAuditEvidenceRetentionStore(pool);
    await expect(store.read(RUN_ID, EVIDENCE_REF)).rejects.toThrow("public_audit_evidence_retention_read_invalid");
  });

  it("read rechaza valores de clase o de retención fuera del contrato", async () => {
    const badClase = new PostgresPublicAuditEvidenceRetentionStore(poolReturning([{ ...CANDIDATE_ROW, clase: "otro" }]).pool);
    await expect(badClase.read(RUN_ID, EVIDENCE_REF)).rejects.toThrow("public_audit_evidence_retention_read_invalid");
    const badHold = new PostgresPublicAuditEvidenceRetentionStore(poolReturning([{ ...CANDIDATE_ROW, hold_status: "pending" }]).pool);
    await expect(badHold.read(RUN_ID, EVIDENCE_REF)).rejects.toThrow("public_audit_evidence_retention_read_invalid");
  });

  it("withdraw y placeHold llaman a su función auditada con run y evidencia, y validan UUID antes", async () => {
    const { pool, query } = poolReturning();
    const store = new PostgresPublicAuditEvidenceRetentionStore(pool);
    await store.withdraw(RUN_ID, EVIDENCE_REF);
    expect(query).toHaveBeenLastCalledWith("SELECT public.ds_withdraw_public_audit_evidence_v1($1, $2)", [RUN_ID, EVIDENCE_REF]);
    await store.placeHold(RUN_ID, EVIDENCE_REF);
    expect(query).toHaveBeenLastCalledWith("SELECT public.ds_place_public_audit_evidence_hold_v1($1, $2)", [RUN_ID, EVIDENCE_REF]);
    await expect(store.withdraw(RUN_ID, "x")).rejects.toThrow("public_audit_evidence_retention_invalid");
    await expect(store.placeHold("x", EVIDENCE_REF)).rejects.toThrow("public_audit_evidence_retention_invalid");
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("liftHold exige fecha AAAA-MM-DD de revisión jurídica antes de consultar", async () => {
    const { pool, query } = poolReturning();
    const store = new PostgresPublicAuditEvidenceRetentionStore(pool);
    for (const legalReviewDate of ["2026-12-24T00:00:00Z", "24/12/2026", "2026-12-2", ""]) {
      await expect(
        store.liftHold(RUN_ID, EVIDENCE_REF, { reason: "revisado", legalReviewDate }),
      ).rejects.toThrow("public_audit_evidence_retention_invalid");
    }
    expect(query).not.toHaveBeenCalled();
  });

  it("liftHold pasa motivo y fecha como parámetros tipados ::date", async () => {
    const { pool, query } = poolReturning();
    const store = new PostgresPublicAuditEvidenceRetentionStore(pool);
    await store.liftHold(RUN_ID, EVIDENCE_REF, { reason: "revisado", legalReviewDate: "2026-12-24" });
    expect(query).toHaveBeenCalledWith(
      "SELECT public.ds_lift_public_audit_evidence_hold_v1($1, $2, $3, $4::date)",
      [RUN_ID, EVIDENCE_REF, "revisado", "2026-12-24"],
    );
  });
});
