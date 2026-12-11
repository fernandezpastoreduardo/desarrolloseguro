import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionDevelopmentSecurityDatabase } from "./provision-database.js";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "./postgres-test-safety.js";
import { PostgresPublicAuditJobStore } from "./public-audit-job-store.js";

const ADMIN_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const OPT_IN = process.env[POSTGRES_TEST_OPT_IN];
const SAFE_TARGET = isSafePostgresTestTarget(ADMIN_DATABASE_URL, OPT_IN);
const describePostgres = SAFE_TARGET ? describe : describe.skip;
const API_PASSWORD = "development-security-public-audit-store-api-test-only";
const MIGRATOR_PASSWORD = "development-security-public-audit-store-migrator-test-only";
const WORKER_PASSWORD = "development-security-public-audit-store-worker-test-only";
const PUBLIC_WORKER_PASSWORD = "development-security-public-audit-store-public-worker-test-only";
const ROLES = ["ds_read", "ds_migrator", "ds_api", "ds_worker", "ds_public_worker", "ds_public_worker_login"];

describePostgres.sequential("public audit job store PostgreSQL contract", () => {
  let basePool: Pool | undefined;
  let targetAdminPool: Pool | undefined;
  let apiPool: Pool | undefined;
  let apiStore: PostgresPublicAuditJobStore;
  let workerStore: PostgresPublicAuditJobStore;
  let rolesWereAbsent = false;
  let targetDatabaseWasAbsent = false;
  const suffix = randomUUID().replaceAll("-", "");
  const targetDatabaseName = `development_security_test_public_audit_store_${suffix.slice(0, 12)}`;
  const hostname = `store-${suffix}.example.org`;
  const jobId = randomUUID();
  const targetUrl = `https://${hostname}/`;
  const queuedAt = new Date("2026-12-10T12:00:00.000Z");

  beforeAll(async () => {
    if (!ADMIN_DATABASE_URL) return;
    basePool = new Pool({ connectionString: ADMIN_DATABASE_URL, max: 1 });
    const existing = await basePool.query<{ database_exists: boolean; role_count: number }>(
      `SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = $1) AS database_exists,
         (SELECT count(*)::integer FROM pg_roles WHERE rolname = ANY($2::text[])) AS role_count`,
      [targetDatabaseName, ROLES],
    );
    if (existing.rows[0]?.database_exists || existing.rows[0]?.role_count !== 0) {
      throw new Error("public_audit_job_store_postgres_cluster_must_be_clean");
    }
    rolesWereAbsent = true;
    targetDatabaseWasAbsent = true;
    await provisionDevelopmentSecurityDatabase({
      adminUrl: ADMIN_DATABASE_URL,
      databaseName: targetDatabaseName,
      migratorPassword: MIGRATOR_PASSWORD,
      apiPassword: API_PASSWORD,
      workerPassword: WORKER_PASSWORD,
      publicWorkerPassword: PUBLIC_WORKER_PASSWORD,
      isolatedTestOptIn: OPT_IN,
    });

    const targetAdminUrl = new URL(ADMIN_DATABASE_URL);
    targetAdminUrl.pathname = `/${targetDatabaseName}`;
    targetAdminPool = new Pool({ connectionString: targetAdminUrl.toString(), max: 1 });
    const apiUrl = new URL(targetAdminUrl);
    apiUrl.username = "ds_api";
    apiUrl.password = API_PASSWORD;
    apiPool = new Pool({ connectionString: apiUrl.toString(), max: 1 });
    apiStore = new PostgresPublicAuditJobStore(apiPool);
    workerStore = new PostgresPublicAuditJobStore(targetAdminPool);

    await targetAdminPool.query(
      "INSERT INTO public.ds_domains(hostname, enrollment, profile_version) VALUES ($1, 'on_demand', 'public-audit-v1')",
      [hostname],
    );
    await targetAdminPool.query(
      `INSERT INTO public.ds_public_audit_jobs(id, hostname, target_url, queued_at, available_at)
       VALUES ($1, $2, $3, $4, $4)`,
      [jobId, hostname, targetUrl, queuedAt],
    );
  }, 60_000);

  afterAll(async () => {
    await apiPool?.end();
    await targetAdminPool?.end();
    if (!basePool) return;
    try {
      if (targetDatabaseWasAbsent) {
        await basePool.query(`DROP DATABASE IF EXISTS "${targetDatabaseName}"`);
      }
      if (rolesWereAbsent) {
        await basePool.query("REVOKE ds_read FROM ds_api");
        await basePool.query("REVOKE ds_public_worker FROM ds_public_worker_login");
        await basePool.query("DROP ROLE IF EXISTS ds_public_worker_login, ds_worker, ds_api, ds_read, ds_public_worker, ds_migrator");
      }
    } finally {
      await basePool.end();
    }
  });

  it("uses API and public-worker roles across the dedicated queue functions", async () => {
    if (!targetAdminPool || !apiPool) return;
    await expect(apiStore.readJob(hostname, jobId)).resolves.toMatchObject({
      jobId,
      hostname,
      profileVersion: "public-audit-v1",
      state: "queued",
      queuedAt: queuedAt.toISOString(),
      progress: null,
      reportId: null,
    });
    await expect(apiStore.claimNext(30_000)).rejects.toThrow();
    await expect(apiPool.query(
      "SELECT * FROM public.ds_public_audit_jobs WHERE hostname = $1",
      [hostname],
    )).rejects.toThrow();

    await targetAdminPool.query("SET ROLE ds_public_worker");
    try {
      await expect(workerStore.readJob(hostname, jobId)).rejects.toThrow();
      const claimed = await workerStore.claimNext(30_000);
      expect(claimed).toMatchObject({
        jobId,
        hostname,
        profileVersion: "public-audit-v1",
        targetUrl,
      });
      if (!claimed) throw new Error("public_audit_job_claim_missing");
      const firstClaimSnapshot = await apiStore.readJob(hostname, jobId);
      if (!firstClaimSnapshot?.startedAt) throw new Error("public_audit_job_started_at_missing");

      await expect(workerStore.renewLease(jobId, claimed.leaseToken, 60_000)).resolves.toBe(true);
      await expect(workerStore.updateProgress(jobId, claimed.leaseToken, {
        stage: "capture",
        code: "partial",
      })).resolves.toBe(true);
      await expect(apiStore.readJob(hostname, jobId)).resolves.toMatchObject({
        state: "running",
        progress: { stage: "capture", code: "partial" },
      });

      await targetAdminPool.query("RESET ROLE");
      await targetAdminPool.query(
        "UPDATE public.ds_public_audit_jobs SET lease_until = now() - interval '1 second' WHERE id = $1",
        [jobId],
      );
      await targetAdminPool.query("SET ROLE ds_public_worker");
      await expect(workerStore.recoverExpired(10)).resolves.toBe(1);
      await expect(workerStore.renewLease(jobId, claimed.leaseToken, 60_000)).resolves.toBe(false);
      await expect(workerStore.updateProgress(jobId, claimed.leaseToken, {
        stage: "luna_analysis",
        code: "completed",
      })).resolves.toBe(false);
      await expect(workerStore.fail(jobId, claimed.leaseToken, "capture_failed")).resolves.toBe(false);

      await expect(apiStore.readJob(hostname, jobId)).resolves.toMatchObject({
        state: "queued",
        startedAt: firstClaimSnapshot.startedAt,
        finishedAt: null,
        progress: null,
      });

      const retriedClaim = await workerStore.claimNext(30_000);
      expect(retriedClaim).toMatchObject({ jobId, hostname, profileVersion: "public-audit-v1" });
      if (!retriedClaim) throw new Error("public_audit_job_retry_claim_missing");
      expect(retriedClaim.leaseToken).not.toBe(claimed.leaseToken);
      await expect(workerStore.fail(jobId, retriedClaim.leaseToken, "capture_failed")).resolves.toBe(true);
    } finally {
      await targetAdminPool.query("RESET ROLE").catch(() => undefined);
    }

    await expect(apiStore.readJob(hostname, jobId)).resolves.toMatchObject({
      state: "failed",
      errorCode: "capture_failed",
      reportId: null,
    });
    const failedHistory = await targetAdminPool.query(
      "SELECT * FROM public.ds_read_public_audit_history($1, 12)",
      [hostname],
    );
    expect(failedHistory.rows).toHaveLength(0);
  }, 60_000);
});
