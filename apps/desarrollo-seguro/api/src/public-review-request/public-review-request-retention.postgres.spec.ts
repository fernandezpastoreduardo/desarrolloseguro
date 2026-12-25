import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PostgresReviewRequestStore } from "./public-review-request.postgres.js";
import type { StoredPublicReviewRequest } from "./public-review-request.service.js";

/* Cierre, retención en suspenso y purga (migración 108). Mismas condiciones que la suite de la cola. */
const ADMIN_URL = process.env.DS_TEST_DATABASE_URL;
const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function isolatedTarget(url: string | undefined): boolean {
  try {
    if (url === undefined) return false;
    const parsed = new URL(url);
    return LOOPBACK.has(parsed.hostname) && parsed.pathname.startsWith("/development_security_test_");
  } catch {
    return false;
  }
}

const describePostgres = process.env.DS_TEST_POSTGRES_ISOLATED === "1" && isolatedTarget(ADMIN_URL) ? describe : describe.skip;

function runtimePool(user: string, password: string): Pool {
  const url = new URL(ADMIN_URL as string);
  url.username = user;
  url.password = password;
  url.pathname = "/development_security_test_runtime";
  url.search = "";
  return new Pool({ connectionString: url.toString(), max: 2 });
}

describePostgres.sequential("public review request closure and retention", () => {
  let api: Pool;
  let owner: Pool;
  let store: PostgresReviewRequestStore;

  beforeAll(() => {
    api = runtimePool("ds_api", "desarrollo-seguro-api-test-only");
    owner = runtimePool("ds_migrator", "development-security-migrator-test-only");
    store = new PostgresReviewRequestStore(api);
  });

  afterAll(async () => {
    await api.end();
    await owner.end();
  });

  async function insert(): Promise<string> {
    const record: StoredPublicReviewRequest = {
      requestId: randomUUID(),
      receivedAt: new Date(Date.now() - 60_000),
      hostname: "sitio-revision.com",
      reportId: "0d1e2f3a-4b5c-4d6e-8f70-123456789abc",
      reason: "Motivo sintético de prueba.",
      contactEmail: "persona@example.com",
      requestType: "factual_error",
      requesterName: "Nombre sintético",
      identityVerificationProvided: false,
      evidence: "Evidencia sintética.",
    };
    await store.insert(record);
    return record.requestId;
  }

  const close = (requestId: string, outcome = "rejected") =>
    owner.query("SELECT public.ds_close_public_review_request($1, $2, now(), now())", [requestId, outcome]);
  const hold = (requestId: string, value: boolean) =>
    owner.query("SELECT public.ds_set_public_review_legal_hold($1, $2)", [requestId, value]);
  const age = (requestId: string, interval: string) =>
    owner.query(
      `UPDATE public.ds_review_requests SET received_at = received_at - $2::interval, decided_at = decided_at - $2::interval,
         responded_at = responded_at - $2::interval, closed_at = closed_at - $2::interval WHERE request_id = $1`,
      [requestId, interval],
    );
  const purge = () => owner.query("SELECT public.ds_purge_closed_review_requests() AS deleted_rows");
  async function stored(requestId: string) {
    const result = await owner.query(
      `SELECT r.reason, r.contact_email, r.requester_name, r.evidence, r.closure_outcome,
              r.purged_at IS NOT NULL AS purged, o.status AS mail
         FROM public.ds_review_requests r JOIN public.ds_review_mail_outbox o USING (request_id)
        WHERE r.request_id = $1`,
      [requestId],
    );
    return result.rows[0];
  }
  const intact = { reason: "Motivo sintético de prueba.", contact_email: "persona@example.com", purged: false };
  const redacted = { reason: null, contact_email: null, requester_name: null, evidence: null, purged: true };

  it("closes once, only with one of the four answers and with decision and reply dates", async () => {
    const id = await insert();
    await expect(close(id, "ignored")).rejects.toThrow();
    await expect(
      owner.query("SELECT public.ds_close_public_review_request($1, 'rejected', now(), NULL)", [id]),
    ).rejects.toThrow("public_review_closure_dates_invalid");
    await close(id, "incomplete");
    expect((await stored(id)).closure_outcome).toBe("incomplete");
    await expect(close(id)).rejects.toThrow("public_review_request_not_closable");
  });

  it("redacts the personal data 12 months after closure and keeps the case record", async () => {
    const id = await insert();
    await close(id, "accepted");
    await age(id, "12 months 1 day");
    await purge();
    expect(await stored(id)).toMatchObject({ ...redacted, closure_outcome: "accepted", mail: "dead" });
    expect((await store.claimDue(50, 600)).some((row) => row.requestId === id)).toBe(false);
  });

  it("keeps a request closed less than 12 months ago and one never closed, however old", async () => {
    const recent = await insert();
    await close(recent);
    await age(recent, "11 months 27 days");
    const open = await insert();
    await age(open, "3 years");
    await purge();
    expect(await stored(recent)).toMatchObject(intact);
    expect(await stored(open)).toMatchObject(intact);
  });

  it("excludes only the request under legal hold, and purges it once released", async () => {
    const held = await insert();
    const other = await insert();
    for (const id of [held, other]) {
      await close(id);
      await age(id, "2 years");
    }
    await hold(held, true);
    await purge();
    expect(await stored(held)).toMatchObject(intact);
    expect(await stored(other)).toMatchObject(redacted);
    await hold(held, false);
    await purge();
    expect(await stored(held)).toMatchObject(redacted);
    await expect(hold(held, true)).rejects.toThrow("public_review_request_not_holdable");
  });

  it("gives the API role no way to close, hold or purge", async () => {
    const id = await insert();
    await expect(api.query("SELECT public.ds_close_public_review_request($1, 'rejected', now(), now())", [id])).rejects.toThrow("permission denied");
    await expect(api.query("SELECT public.ds_set_public_review_legal_hold($1, true)", [id])).rejects.toThrow("permission denied");
    await expect(api.query("SELECT public.ds_purge_closed_review_requests()")).rejects.toThrow("permission denied");
  });
});
