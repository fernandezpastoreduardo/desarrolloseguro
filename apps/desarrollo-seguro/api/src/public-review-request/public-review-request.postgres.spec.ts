import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PostgresReviewRequestStore } from "./public-review-request.postgres.js";
import type { StoredPublicReviewRequest } from "./public-review-request.service.js";

/*
 * Corre contra la base de runtime que aprovisiona `provision-database` (roles, esquema y migraciones). Se usa el
 * rol real ds_api para escribir y leer; la comprobación de filas usa el propietario del esquema (ds_migrator),
 * porque ds_api no tiene permisos directos sobre las tablas. Solo con DS_TEST_POSTGRES_ISOLATED=1 y una URL
 * de loopback cuyo nombre empieza por development_security_test_. En cualquier otro caso se omite.
 */
const ADMIN_URL = process.env.DS_TEST_DATABASE_URL;
const RUNTIME_DATABASE = "development_security_test_runtime";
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

const ENABLED = process.env.DS_TEST_POSTGRES_ISOLATED === "1" && isolatedTarget(ADMIN_URL);
const describePostgres = ENABLED ? describe : describe.skip;

const REPORT_ID = "0d1e2f3a-4b5c-4d6e-8f70-123456789abc";

function runtimePool(user: string, password: string): Pool {
  const url = new URL(ADMIN_URL as string);
  url.username = user;
  url.password = password;
  url.pathname = `/${RUNTIME_DATABASE}`;
  url.search = "";
  return new Pool({ connectionString: url.toString(), max: 2 });
}

function request(overrides: Partial<StoredPublicReviewRequest> = {}): StoredPublicReviewRequest {
  return {
    requestId: randomUUID(),
    receivedAt: new Date(),
    hostname: "sitio-revision.com",
    reportId: REPORT_ID,
    reason: "Motivo sintético de prueba.",
    contactEmail: "persona@example.com",
    requestType: "factual_error",
    requesterName: null,
    identityVerificationProvided: false,
    evidence: null,
    ...overrides,
  };
}

describePostgres.sequential("public review requests over PostgreSQL", () => {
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

  it("stores the request and its mail entry in one call, both pending", async () => {
    const record = request();
    await store.insert(record);

    const rows = await owner.query<{ status: string; attempts: number }>(
      `SELECT o.status, o.attempts
         FROM public.ds_review_mail_outbox o
         JOIN public.ds_review_requests r ON r.request_id = o.request_id
        WHERE r.request_id = $1`,
      [record.requestId],
    );
    expect(rows.rows).toEqual([{ status: "pending", attempts: 0 }]);
  });

  it("stores nothing when the call is refused, so no mail entry is left without its request", async () => {
    const record = request({ requestType: "multa" as never });
    await expect(store.insert(record)).rejects.toThrow();

    const count = await owner.query<{ n: string }>(
      "SELECT count(*)::text AS n FROM public.ds_review_requests WHERE request_id = $1",
      [record.requestId],
    );
    expect(count.rows[0]!.n).toBe("0");
  });

  it("refuses a request whose id is already stored and leaves the first entry untouched", async () => {
    const record = request();
    await store.insert(record);
    await expect(store.insert({ ...record, reason: "otro motivo" })).rejects.toThrow();

    const count = await owner.query<{ n: string }>(
      "SELECT count(*)::text AS n FROM public.ds_review_mail_outbox WHERE request_id = $1",
      [record.requestId],
    );
    expect(count.rows[0]!.n).toBe("1");
  });

  it("claims a due entry once, under a lease, and counts the attempt", async () => {
    const record = request();
    await store.insert(record);

    const first = await store.claimDue(50, 600);
    const mine = first.find((row) => row.requestId === record.requestId);
    expect(mine).toMatchObject({
      requestId: record.requestId,
      hostname: "sitio-revision.com",
      contactEmail: "persona@example.com",
      requestType: "factual_error",
      attempts: 1,
    });

    const second = await store.claimDue(50, 600);
    expect(second.some((row) => row.requestId === record.requestId)).toBe(false);
  });

  it("keeps a retryable entry out of the queue until its time and then returns it", async () => {
    const record = request();
    await store.insert(record);
    await store.claimDue(50, 600);

    await store.settle(record.requestId, {
      status: "retryable",
      nextAttemptAt: new Date(Date.now() + 60 * 60 * 1000),
      errorCode: "network_error",
    });
    expect((await store.claimDue(50, 600)).some((row) => row.requestId === record.requestId)).toBe(false);

    await owner.query(
      "UPDATE public.ds_review_mail_outbox SET next_attempt_at = now() - interval '1 second' WHERE request_id = $1",
      [record.requestId],
    );
    const again = await store.claimDue(50, 600);
    expect(again.find((row) => row.requestId === record.requestId)?.attempts).toBe(2);
  });

  it("marks a delivered entry sent and it is never claimed again", async () => {
    const record = request();
    await store.insert(record);
    await store.claimDue(50, 600);
    await store.settle(record.requestId, { status: "sent", nextAttemptAt: null, errorCode: null });

    const row = await owner.query<{ status: string; sent_at: Date | null }>(
      "SELECT status, sent_at FROM public.ds_review_mail_outbox WHERE request_id = $1",
      [record.requestId],
    );
    expect(row.rows[0]!.status).toBe("sent");
    expect(row.rows[0]!.sent_at).toBeInstanceOf(Date);
    expect((await store.claimDue(50, 600)).some((r) => r.requestId === record.requestId)).toBe(false);
  });

  it("marks an entry dead without deleting the request", async () => {
    const record = request();
    await store.insert(record);
    await store.claimDue(50, 600);
    await store.settle(record.requestId, {
      status: "dead",
      nextAttemptAt: null,
      errorCode: "tls_certificate_invalid",
    });

    const requests = await owner.query<{ n: string }>(
      "SELECT count(*)::text AS n FROM public.ds_review_requests WHERE request_id = $1",
      [record.requestId],
    );
    const outbox = await owner.query<{ status: string; last_error_code: string }>(
      "SELECT status, last_error_code FROM public.ds_review_mail_outbox WHERE request_id = $1",
      [record.requestId],
    );
    expect(requests.rows[0]!.n).toBe("1");
    expect(outbox.rows[0]).toEqual({ status: "dead", last_error_code: "tls_certificate_invalid" });
  });

  it("refuses a status outside the closed set and an error code that is not a code", async () => {
    const record = request();
    await store.insert(record);
    await expect(
      store.settle(record.requestId, { status: "lost" as never, nextAttemptAt: null, errorCode: null }),
    ).rejects.toThrow();
    await expect(
      store.settle(record.requestId, { status: "dead", nextAttemptAt: null, errorCode: "host smtp.example.test" }),
    ).rejects.toThrow();
  });

  it("gives the API role no direct access to the tables", async () => {
    await expect(api.query("SELECT 1 FROM public.ds_review_requests LIMIT 1")).rejects.toThrow();
    await expect(api.query("SELECT 1 FROM public.ds_review_mail_outbox LIMIT 1")).rejects.toThrow();
  });
});
