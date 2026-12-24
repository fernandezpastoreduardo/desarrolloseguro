import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Pool, type PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildTlsCertificateForensicsV1, type TlsCertificateForensicsV1 } from "@desarrolloseguro/core";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "./postgres-test-safety.js";
import { runDevelopmentSecurityMigrations } from "./run-migrations.js";
import { PostgresTlsCertificateForensicsStore } from "./tls-certificate-forensics-store.js";

const ADMIN_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const describePostgres = isSafePostgresTestTarget(ADMIN_DATABASE_URL, process.env[POSTGRES_TEST_OPT_IN])
  ? describe
  : describe.skip;
const RUNTIME_DATABASE = "development_security_test_runtime";
const WORKER_PASSWORD = "desarrollo-seguro-worker-test-only";
const API_PASSWORD = "desarrollo-seguro-api-test-only";
const DAY_MS = 24 * 60 * 60 * 1_000;
const MIGRATION_VERSION = "100_tls_certificate_forensics";
const FINGERPRINT = Array.from({ length: 32 }, (_, index) => (index + 1).toString(16).padStart(2, "0").toUpperCase()).join(":");
const SERVER_CA_FINGERPRINT = Array.from({ length: 32 }, () => "EE").join(":");

function runtimeUrl(username: string, password: string): string {
  if (!ADMIN_DATABASE_URL) throw new Error("DS_TEST_DATABASE_URL_required");
  const url = new URL(ADMIN_DATABASE_URL);
  url.pathname = `/${RUNTIME_DATABASE}`;
  url.username = username;
  url.password = password;
  return url.toString();
}

function adminRuntimeUrl(): string {
  if (!ADMIN_DATABASE_URL) throw new Error("DS_TEST_DATABASE_URL_required");
  const url = new URL(ADMIN_DATABASE_URL);
  url.pathname = `/${RUNTIME_DATABASE}`;
  return url.toString();
}

function recordObservedAt(observedAt: Date, host: string): TlsCertificateForensicsV1 {
  return buildTlsCertificateForensicsV1({
    host,
    observedAt: observedAt.toISOString(),
    authorizationErrorCode: "CERT_HAS_EXPIRED",
    derivedCategory: "expired",
    hostCertificateRelation: "not_covered",
    leaf: {
      sha256: FINGERPRINT,
      commonName: host,
      subjectAltNames: [`DNS:${host}`],
      issuerCommonName: "Autoridad de prueba",
      issuerOrganization: null,
      validFrom: "2020-01-01T00:00:00.000Z",
      validTo: "2021-01-01T00:00:00.000Z",
    },
    chainSha256: [FINGERPRINT, SERVER_CA_FINGERPRINT],
    trustStore: "node_default_root_store",
  });
}

async function createJob(admin: Pool, hostname: string): Promise<string> {
  await admin.query(
    "INSERT INTO ds_domains (hostname, enrollment, profile_version) VALUES ($1, 'on_demand', 'public-audit-v1')",
    [hostname],
  );
  // El trabajo ligado es el de la auditoría pública V2 (ds_public_audit_jobs).
  const job = await admin.query<{ id: string }>(
    "INSERT INTO ds_public_audit_jobs (hostname, target_url) VALUES ($1, $2) RETURNING id",
    [hostname, `https://${hostname}/`],
  );
  return job.rows[0]!.id;
}

async function asRole(admin: Pool, role: string, statement: string): Promise<unknown> {
  const client: PoolClient = await admin.connect();
  try {
    await client.query(`SET ROLE ${role}`);
    return await client.query(statement);
  } finally {
    await client.query("RESET ROLE").catch(() => undefined);
    client.release();
  }
}

describePostgres("TLS certificate forensics store (PostgreSQL)", () => {
  let admin: Pool;
  let worker: Pool;
  let api: Pool;

  beforeAll(() => {
    admin = new Pool({ connectionString: adminRuntimeUrl(), max: 2 });
    worker = new Pool({ connectionString: runtimeUrl("ds_worker", WORKER_PASSWORD), max: 1 });
    api = new Pool({ connectionString: runtimeUrl("ds_api", API_PASSWORD), max: 1 });
  });

  afterAll(async () => {
    await Promise.all([admin?.end(), worker?.end(), api?.end()]);
  });

  it("records migration 100 once even when the migrations run a second time", async () => {
    await runDevelopmentSecurityMigrations(admin);
    await runDevelopmentSecurityMigrations(admin);

    const applied = await admin.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM ds_schema_migrations WHERE version = $1",
      [MIGRATION_VERSION],
    );
    expect(applied.rows[0]?.count).toBe("1");
  });

  it("can be executed again on a database that already has it", async () => {
    const sql = readFileSync(new URL("../migrations/100_tls_certificate_forensics.sql", import.meta.url), "utf8");
    await admin.query(sql);
    await admin.query(sql);

    const definition = await admin.query<{ definition: string }>(
      "SELECT pg_get_functiondef('public.ds_validate_check_result_before_insert()'::regprocedure) AS definition",
    );
    expect(definition.rows[0]!.definition.match(/WHEN 'certificateFailureReason'/gu)).toHaveLength(1);
  });

  it("lets the real worker role record a scan failure", async () => {
    // Con permiso, la función responde que no hay arriendo; sin él, 42501.
    await expect(worker.query("SELECT ds_fail_scan($1, $2, 'executor_failed', 3, NULL::jsonb)", [
      randomUUID(), randomUUID(),
    ])).rejects.toThrow(/scan_lease_lost/u);
  });

  it("stores a validated record linked to its audit job", async () => {
    const hostname = `tls-e-${randomUUID().replaceAll("-", "")}.example.org`;
    const jobId = await createJob(admin, hostname);
    const record = recordObservedAt(new Date(), hostname);

    await new PostgresTlsCertificateForensicsStore(worker).save(jobId, record);

    const stored = await admin.query<{
      job_id: string;
      expires_at: Date;
      observed_at: Date;
      leaf_sha256: string;
      chain_sha256: string[];
      trust_store: string;
    }>(
      "SELECT job_id, observed_at, expires_at, leaf_sha256, chain_sha256, trust_store FROM ds_tls_certificate_forensics WHERE job_id = $1",
      [jobId],
    );
    expect(stored.rows).toHaveLength(1);
    expect(stored.rows[0]).toMatchObject({
      job_id: jobId,
      leaf_sha256: FINGERPRINT,
      chain_sha256: [FINGERPRINT, SERVER_CA_FINGERPRINT],
      trust_store: "node_default_root_store",
    });
    expect(stored.rows[0]!.expires_at.getTime() - stored.rows[0]!.observed_at.getTime()).toBe(90 * DAY_MS);
  });

  it("rejects a record whose expiry does not follow the 90-day rule before touching the database", async () => {
    const hostname = `tls-e-${randomUUID().replaceAll("-", "")}.example.org`;
    const jobId = await createJob(admin, hostname);
    const record = recordObservedAt(new Date(), hostname);

    await expect(
      new PostgresTlsCertificateForensicsStore(worker).save(jobId, { ...record, expiresAt: "2099-01-01T00:00:00.000Z" }),
    ).rejects.toThrow(TypeError);
    await expect(new PostgresTlsCertificateForensicsStore(worker).save("not-a-uuid", record)).rejects.toThrow(TypeError);
  });

  it("refuses in the database to keep CN or SAN for a certificate that covers the host (dictamen 32)", async () => {
    const hostname = `tls-e-${randomUUID().replaceAll("-", "")}.example.org`;
    const jobId = await createJob(admin, hostname);
    const insert = (relation: string, commonName: string | null, names: string[]) => admin.query(
      `INSERT INTO ds_tls_certificate_forensics (job_id, host, observed_at, expires_at, authorization_error_code,
         host_certificate_relation, leaf_sha256, leaf_common_name, leaf_subject_alt_names, chain_sha256, trust_store)
       VALUES ($1, $2, now(), now() + interval '2160 hours', 'CERT_HAS_EXPIRED', $3, $4, $5, $6, ARRAY[$4::text], 'node_default_root_store')`,
      [jobId, hostname, relation, FINGERPRINT, commonName, names],
    );
    await expect(insert("covered", hostname, [])).rejects.toMatchObject({ code: "23514" });
    await expect(insert("covered", null, [`DNS:${hostname}`])).rejects.toMatchObject({ code: "23514" });
    await expect(insert("maybe", null, [])).rejects.toMatchObject({ code: "23514" });
    await expect(insert("covered", null, [])).resolves.toMatchObject({ rowCount: 1 });
  });

  it("purges exactly the records whose 90-day expiry has passed", async () => {
    const now = new Date();
    const hostname = `tls-e-${randomUUID().replaceAll("-", "")}.example.org`;
    const jobId = await createJob(admin, hostname);
    const store = new PostgresTlsCertificateForensicsStore(worker);
    await store.save(jobId, recordObservedAt(new Date(now.getTime() - 89 * DAY_MS), hostname));
    await store.save(jobId, recordObservedAt(new Date(now.getTime() - 91 * DAY_MS), hostname));

    const purged = await admin.query<{ deleted: number }>(
      "SELECT public.ds_purge_tls_certificate_forensics_v1($1) AS deleted",
      [now],
    );
    expect(purged.rows[0]!.deleted).toBeGreaterThanOrEqual(1);

    const remaining = await admin.query<{ observed_at: Date }>(
      "SELECT observed_at FROM ds_tls_certificate_forensics WHERE job_id = $1",
      [jobId],
    );
    expect(remaining.rows).toHaveLength(1);
    expect(remaining.rows[0]!.observed_at.getTime()).toBe(now.getTime() - 89 * DAY_MS);
  });

  it("lets the worker only insert: it cannot read, change, delete or purge the records", async () => {
    const denied = { code: "42501" };
    await expect(worker.query("SELECT 1 FROM ds_tls_certificate_forensics")).rejects.toMatchObject(denied);
    await expect(worker.query("UPDATE ds_tls_certificate_forensics SET host = host")).rejects.toMatchObject(denied);
    await expect(worker.query("DELETE FROM ds_tls_certificate_forensics")).rejects.toMatchObject(denied);
    await expect(worker.query("SELECT public.ds_purge_tls_certificate_forensics_v1(now())")).rejects.toMatchObject(denied);
  });

  it("gives the API no access to the records or to the purge function", async () => {
    const denied = { code: "42501" };
    await expect(api.query("SELECT 1 FROM ds_tls_certificate_forensics")).rejects.toMatchObject(denied);
    await expect(api.query("DELETE FROM ds_tls_certificate_forensics")).rejects.toMatchObject(denied);
    await expect(api.query("SELECT public.ds_purge_tls_certificate_forensics_v1(now())")).rejects.toMatchObject(denied);
    await expect(asRole(admin, "ds_read", "SELECT 1 FROM ds_tls_certificate_forensics")).rejects.toMatchObject(denied);
  });

  it("keeps the table closed to PUBLIC and grants INSERT only to the worker", async () => {
    const privileges = await admin.query<{ worker_insert: boolean; worker_select: boolean; public_select: boolean }>(
      `SELECT has_table_privilege('ds_worker', 'public.ds_tls_certificate_forensics', 'INSERT') AS worker_insert,
              has_table_privilege('ds_worker', 'public.ds_tls_certificate_forensics', 'SELECT') AS worker_select,
              has_table_privilege('public', 'public.ds_tls_certificate_forensics', 'SELECT') AS public_select`,
    );
    expect(privileges.rows[0]).toEqual({ worker_insert: true, worker_select: false, public_select: false });
  });

  it("is not read or written by API or web code", () => {
    // src de persistence → apps/desarrollo-seguro
    const desarrolloSeguroRoot = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
    const offenders = ["api", "web"].flatMap((area) => findSources(join(desarrolloSeguroRoot, area, "src")))
      .filter((file) => /ds_tls_certificate_forensics|TlsCertificateForensics|tls-certificate-forensics/u.test(readFileSync(file, "utf8")));
    expect(offenders).toEqual([]);
  });
});

function findSources(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return findSources(path);
    return /\.(ts|tsx|js|mjs)$/u.test(entry) ? [path] : [];
  });
}
