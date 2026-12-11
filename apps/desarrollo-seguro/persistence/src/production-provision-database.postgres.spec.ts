import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { DEVELOPMENT_SECURITY_MIGRATION_COUNT } from "./run-migrations.js";
import { publicAuditPublishedReportFixture } from "./public-audit-published-report-fixture.js";
import { PostgresPublicAuditReportStore } from "./public-audit-report-store.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  provisionProductionDevelopmentSecurityDatabase,
  type ProductionProvisioningSettings,
} from "./production-provision-database.js";
import {
  isSafePostgresTestTarget,
  POSTGRES_TEST_OPT_IN,
} from "./postgres-test-safety.js";

const ADMIN_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const TEST_OPT_IN = process.env[POSTGRES_TEST_OPT_IN];
const TARGET_DATABASE_NAME = "development_security_test_production_bootstrap";
const MIGRATOR_PASSWORD = "development-security-production-migrator-test-only";
const API_PASSWORD = "development-security-production-api-test-only";
const WORKER_PASSWORD = "development-security-production-worker-test-only";
const PUBLIC_WORKER_PASSWORD = "development-security-production-public-worker-test-only";
const RETENTION_PASSWORD = "development-security-production-retention-test-only";
const ROLE_NAMES = ["ds_read", "ds_migrator", "ds_api", "ds_worker", "ds_public_worker", "ds_public_worker_login", "ds_retention"];
const TEST_CA = `-----BEGIN CERTIFICATE-----
MIICujCCAaKgAwIBAgIJAOGFXHsIB3TxMA0GCSqGSIb3DQEBCwUAMBIxEDAOBgNV
BAMMB3Rlc3QtY2EwHhcNMjYxMTAzMTUwOTEyWhcNMjYxMTA0MTUwOTEyWjASMRAw
DgYDVQQDDAd0ZXN0LWNhMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA
ojMIj8DAFjkrrJe624wS2RSImcB9gVkzcYlZwqD0iTclLmfPyxMjxdhrGjcefRvv
45Qydbzolmbq19N5CDu5HhKv7dqrJ+yEqKgDHIHznlaSTvALGtHm03OlHH2WnDoK
8DDqiFqxiM5STFvrArxpJ4iRAr4ZF6wOQ5g2KSZ3un/LqfbdCcCzpJU0oK3I5WIB
JWI0wmvMwdHo136+uiPiAgOVoNvTk/mdJLPw0RQ08QpHNQFLhOIVUpnawefR8Ev6
M4TH900LGvPwjh7YWNDv+ZmN8r/p9vWYj1F4qtAoBTtVrf44boqfaW1Z4IjQTA7I
2O8oe8UZu5NapP2XyUyEaQIDAQABoxMwETAPBgNVHRMBAf8EBTADAQH/MA0GCSqG
SIb3DQEBCwUAA4IBAQB4ocB5Hx0xrVuqFu264mvMsIecNgWv3n6MPhqnLNdrzr6v
K3XdrPOZdK/Ai0mKhlmBsnsGbTimDBxlCB2KDkZz6X1Yoa0+BL63SL6uvhWFgzMe
ucYaYJLjWIfAoR4Gp4qnffVLzn1Gfc1oChOlcfrRmHabjSynZrL7sidNde0UJHoH
PpiuO05GSgU4ndXB6DjDh38PYBNEZnvozBkDlNYPhmL/GpFoUMxE7Cx5zbO+t6wi
/6T0YbN8gHlY4HfJcQfDdyB+2yCIWmJ5+EdAjFvhnUUcBt/P7to/bfmZnNjibdwT
3eN1E5F/aRzIfFnwl37sKEea5fdnfJ55/7cCbpAp
-----END CERTIFICATE-----
`;
const describePostgres = isSafePostgresTestTarget(
  ADMIN_DATABASE_URL,
  TEST_OPT_IN,
)
  ? describe
  : describe.skip;

describePostgres.sequential(
  "DS production bootstrap PostgreSQL integration",
  () => {
    let adminPool: Pool | undefined;
    let targetPool: Pool | undefined;
    let workerPool: Pool | undefined;
    let publicWorkerPool: Pool | undefined;
    let retentionPool: Pool | undefined;
    let targetAdminPool: Pool | undefined;
    let targetDatabaseWasAbsent = false;
    let rolesWereAbsent = false;

    beforeAll(async () => {
      if (!ADMIN_DATABASE_URL) return;
      adminPool = new Pool({ connectionString: ADMIN_DATABASE_URL, max: 1 });
      const existing = await adminPool.query<{
        database_exists: boolean;
        role_count: number;
      }>(
        `SELECT
         EXISTS(SELECT 1 FROM pg_database WHERE datname = $1) AS database_exists,
         (SELECT count(*)::integer FROM pg_roles WHERE rolname = ANY($2)) AS role_count`,
        [TARGET_DATABASE_NAME, ROLE_NAMES],
      );
      if (
        existing.rows[0]?.database_exists ||
        existing.rows[0]?.role_count !== 0
      ) {
        throw new Error("development_security_test_cluster_must_be_clean");
      }
      targetDatabaseWasAbsent = true;
      rolesWereAbsent = true;

      const targetUrl = new URL(ADMIN_DATABASE_URL);
      targetUrl.pathname = `/${TARGET_DATABASE_NAME}`;
      targetUrl.username = "ds_api";
      targetUrl.password = API_PASSWORD;
      targetPool = new Pool({ connectionString: targetUrl.toString(), max: 1 });
      const workerUrl = new URL(ADMIN_DATABASE_URL);
      workerUrl.pathname = `/${TARGET_DATABASE_NAME}`;
      workerUrl.username = "ds_worker";
      workerUrl.password = WORKER_PASSWORD;
      workerPool = new Pool({ connectionString: workerUrl.toString(), max: 1 });
      const publicWorkerUrl = new URL(ADMIN_DATABASE_URL);
      publicWorkerUrl.pathname = `/${TARGET_DATABASE_NAME}`;
      publicWorkerUrl.username = "ds_public_worker_login";
      publicWorkerUrl.password = PUBLIC_WORKER_PASSWORD;
      publicWorkerPool = new Pool({ connectionString: publicWorkerUrl.toString(), max: 1 });
      const retentionUrl = new URL(ADMIN_DATABASE_URL);
      retentionUrl.pathname = `/${TARGET_DATABASE_NAME}`;
      retentionUrl.username = "ds_retention";
      retentionUrl.password = RETENTION_PASSWORD;
      retentionPool = new Pool({ connectionString: retentionUrl.toString(), max: 1 });
      const targetAdminUrl = new URL(ADMIN_DATABASE_URL);
      targetAdminUrl.pathname = `/${TARGET_DATABASE_NAME}`;
      targetAdminPool = new Pool({
        connectionString: targetAdminUrl.toString(),
        max: 1,
      });

      const settings: ProductionProvisioningSettings = {
        adminUrl: ADMIN_DATABASE_URL,
        apiDatabaseUrl: targetUrl.toString(),
        workerDatabaseUrl: workerUrl.toString(),
        publicWorkerDatabaseUrl: publicWorkerUrl.toString(),
        retentionDatabaseUrl: retentionUrl.toString(),
        databaseName: TARGET_DATABASE_NAME,
        migratorPassword: MIGRATOR_PASSWORD,
        tlsCa: TEST_CA,
        bootstrapEnabled: "1",
        testPostgresIsolated: TEST_OPT_IN,
      };
      await provisionProductionDevelopmentSecurityDatabase(settings);
    });

    afterAll(async () => {
      if (!adminPool) return;
      try {
        await targetPool?.end();
        await workerPool?.end();
        await publicWorkerPool?.end();
        await retentionPool?.end();
        await targetAdminPool?.end();
        if (targetDatabaseWasAbsent) {
          await adminPool.query(
            `DROP DATABASE IF EXISTS "${TARGET_DATABASE_NAME}"`,
          );
        }
        if (rolesWereAbsent) {
          await adminPool.query("REVOKE ds_read FROM ds_api");
          await adminPool.query("REVOKE ds_public_worker FROM ds_public_worker_login");
          await adminPool.query(
            "DROP ROLE IF EXISTS ds_retention, ds_public_worker_login, ds_public_worker, ds_worker, ds_api, ds_read, ds_migrator",
          );
        }
      } finally {
        await adminPool.end();
      }
    });

    it("creates the exact DS schema with non-privileged roles and only API reader membership", async () => {
      const adminState = await adminPool?.query<{
        database_owner: string;
        api_superuser: boolean;
        api_createdb: boolean;
        api_createrole: boolean;
        migrator_superuser: boolean;
        migrator_createdb: boolean;
        worker_superuser: boolean;
        worker_createdb: boolean;
        worker_login: boolean;
        public_worker_superuser: boolean;
        public_worker_createdb: boolean;
        public_worker_group_login: boolean;
        public_worker_login: boolean;
        public_worker_login_member: boolean;
        public_worker_login_private_member: boolean;
        public_worker_login_memberships: string[];
        public_worker_login_can_connect: boolean;
        public_worker_group_can_connect: boolean;
        retention_superuser: boolean;
        retention_createdb: boolean;
        retention_login: boolean;
        reader_login: boolean;
        api_member_of_reader: boolean;
        worker_role_exists: boolean;
        retention_role_exists: boolean;
      }>(
        `SELECT
         (SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = $1) AS database_owner,
         (SELECT rolsuper FROM pg_roles WHERE rolname = 'ds_api') AS api_superuser,
         (SELECT rolcreatedb FROM pg_roles WHERE rolname = 'ds_api') AS api_createdb,
         (SELECT rolcreaterole FROM pg_roles WHERE rolname = 'ds_api') AS api_createrole,
         (SELECT rolsuper FROM pg_roles WHERE rolname = 'ds_migrator') AS migrator_superuser,
         (SELECT rolcreatedb FROM pg_roles WHERE rolname = 'ds_migrator') AS migrator_createdb,
         (SELECT rolsuper FROM pg_roles WHERE rolname = 'ds_worker') AS worker_superuser,
         (SELECT rolcreatedb FROM pg_roles WHERE rolname = 'ds_worker') AS worker_createdb,
         (SELECT rolcanlogin FROM pg_roles WHERE rolname = 'ds_worker') AS worker_login,
         (SELECT rolsuper FROM pg_roles WHERE rolname = 'ds_public_worker_login') AS public_worker_superuser,
         (SELECT rolcreatedb FROM pg_roles WHERE rolname = 'ds_public_worker_login') AS public_worker_createdb,
         (SELECT rolcanlogin FROM pg_roles WHERE rolname = 'ds_public_worker') AS public_worker_group_login,
         (SELECT rolcanlogin FROM pg_roles WHERE rolname = 'ds_public_worker_login') AS public_worker_login,
         pg_has_role('ds_public_worker_login', 'ds_public_worker', 'MEMBER') AS public_worker_login_member,
         pg_has_role('ds_public_worker_login', 'ds_worker', 'MEMBER') AS public_worker_login_private_member,
         ARRAY(SELECT granted.rolname::text
           FROM pg_auth_members AS membership
           JOIN pg_roles AS granted ON granted.oid = membership.roleid
           JOIN pg_roles AS member ON member.oid = membership.member
           WHERE member.rolname = 'ds_public_worker_login'
           ORDER BY granted.rolname) AS public_worker_login_memberships,
         has_database_privilege('ds_public_worker_login', $1, 'CONNECT') AS public_worker_login_can_connect,
         has_database_privilege('ds_public_worker', $1, 'CONNECT') AS public_worker_group_can_connect,
         (SELECT rolsuper FROM pg_roles WHERE rolname = 'ds_retention') AS retention_superuser,
         (SELECT rolcreatedb FROM pg_roles WHERE rolname = 'ds_retention') AS retention_createdb,
         (SELECT rolcanlogin FROM pg_roles WHERE rolname = 'ds_retention') AS retention_login,
         (SELECT rolcanlogin FROM pg_roles WHERE rolname = 'ds_read') AS reader_login,
         pg_has_role('ds_api', 'ds_read', 'MEMBER') AS api_member_of_reader,
         EXISTS(SELECT 1 FROM pg_roles WHERE rolname = 'ds_worker') AS worker_role_exists,
         EXISTS(SELECT 1 FROM pg_roles WHERE rolname = 'ds_retention') AS retention_role_exists`,
        [TARGET_DATABASE_NAME],
      );

      expect(adminState?.rows[0]).toEqual({
        database_owner: "ds_migrator",
        api_superuser: false,
        api_createdb: false,
        api_createrole: false,
        migrator_superuser: false,
        migrator_createdb: false,
        worker_superuser: false,
        worker_createdb: false,
        worker_login: true,
        public_worker_superuser: false,
        public_worker_createdb: false,
        public_worker_group_login: false,
        public_worker_login: true,
        public_worker_login_member: true,
        public_worker_login_private_member: false,
        public_worker_login_memberships: ["ds_public_worker"],
        public_worker_login_can_connect: true,
        public_worker_group_can_connect: false,
        retention_superuser: false,
        retention_createdb: false,
        retention_login: true,
        reader_login: false,
        api_member_of_reader: true,
        worker_role_exists: true,
        retention_role_exists: true,
      });
      const migrationCount = await targetAdminPool?.query(
        "SELECT count(*)::integer AS count FROM public.ds_schema_migrations",
      );
      expect(migrationCount?.rows[0]?.count).toBe(DEVELOPMENT_SECURITY_MIGRATION_COUNT);
    });

    it("isolates public-audit admission and leases from the legacy worker", async () => {
      if (!targetAdminPool || !workerPool || !targetPool) return;
      const hostname = `queue-${randomUUID().replaceAll("-", "")}.example.org`;

      const privileges = await targetAdminPool.query<{
        public_worker_login: boolean;
        api_enqueue: boolean;
        legacy_enqueue: boolean;
        legacy_public_claim: boolean;
        public_worker_claim: boolean;
        public_worker_store_report: boolean;
        public_worker_publish_report: boolean;
        public_worker_fail: boolean;
        public_worker_generic_finish_denied: boolean;
        legacy_worker_store_denied: boolean;
        legacy_worker_generic_finish_denied: boolean;
        legacy_worker_private_complete: boolean;
        api_read_status: boolean;
        reader_read_status: boolean;
        api_direct_select: boolean;
        reader_direct_select: boolean;
        public_worker_direct_select: boolean;
        public_worker_direct_insert: boolean;
        public_worker_direct_mutation: boolean;
        api_can_select_public_target_url: boolean;
        public_worker_is_read_member: boolean;
      }>(`SELECT
        (SELECT rolcanlogin FROM pg_roles WHERE rolname = 'ds_public_worker') AS public_worker_login,
        has_function_privilege('ds_api', 'public.ds_enqueue_public_audit(text,text)', 'EXECUTE') AS api_enqueue,
        has_function_privilege('ds_worker', 'public.ds_enqueue_public_audit(text,text)', 'EXECUTE') AS legacy_enqueue,
        has_function_privilege('ds_worker', 'public.ds_claim_next_public_audit(integer)', 'EXECUTE') AS legacy_public_claim,
        has_function_privilege('ds_public_worker', 'public.ds_claim_next_public_audit(integer)', 'EXECUTE') AS public_worker_claim,
        has_function_privilege('ds_public_worker', 'public.ds_store_public_audit_report(jsonb)', 'EXECUTE') AS public_worker_store_report,
        has_function_privilege('ds_public_worker', 'public.ds_publish_public_audit_report_under_lease(uuid,uuid,jsonb)', 'EXECUTE') AS public_worker_publish_report,
        has_function_privilege('ds_public_worker', 'public.ds_fail_public_audit(uuid,uuid,text)', 'EXECUTE') AS public_worker_fail,
        NOT has_function_privilege('ds_public_worker', 'public.ds_finish_public_audit(uuid,uuid,text,text,uuid,uuid)', 'EXECUTE') AS public_worker_generic_finish_denied,
        NOT has_function_privilege('ds_worker', 'public.ds_store_public_audit_report(jsonb)', 'EXECUTE') AS legacy_worker_store_denied,
        NOT has_function_privilege('ds_worker', 'public.ds_finish_public_audit(uuid,uuid,text,text,uuid,uuid)', 'EXECUTE') AS legacy_worker_generic_finish_denied,
        has_function_privilege('ds_worker', 'public.ds_complete_scan_with_privacy(uuid,uuid,timestamptz,text,timestamptz,text,jsonb,jsonb,jsonb,jsonb)', 'EXECUTE') AS legacy_worker_private_complete,
        has_function_privilege('ds_api', 'public.ds_read_public_audit_job(text,uuid)', 'EXECUTE') AS api_read_status,
        has_function_privilege('ds_read', 'public.ds_read_public_audit_job(text,uuid)', 'EXECUTE') AS reader_read_status,
        has_table_privilege('ds_api', 'public.ds_public_audit_jobs', 'SELECT') AS api_direct_select,
        has_table_privilege('ds_read', 'public.ds_public_audit_jobs', 'SELECT') AS reader_direct_select,
        has_table_privilege('ds_public_worker', 'public.ds_public_audit_jobs', 'SELECT') AS public_worker_direct_select,
        has_table_privilege('ds_public_worker', 'public.ds_public_audit_jobs', 'INSERT') AS public_worker_direct_insert,
        (has_table_privilege('ds_public_worker', 'public.ds_public_audit_jobs', 'UPDATE')
          OR has_table_privilege('ds_public_worker', 'public.ds_public_audit_jobs', 'DELETE')
          OR has_table_privilege('ds_public_worker', 'public.ds_public_audit_jobs', 'TRUNCATE')) AS public_worker_direct_mutation,
        has_column_privilege('ds_api', 'public.ds_public_audit_jobs', 'target_url', 'SELECT') AS api_can_select_public_target_url,
        pg_has_role('ds_public_worker', 'ds_read', 'MEMBER') AS public_worker_is_read_member`);
      expect(privileges.rows[0]).toEqual({
        public_worker_login: false,
        api_enqueue: true,
        legacy_enqueue: false,
        legacy_public_claim: false,
        public_worker_claim: true,
        public_worker_store_report: false,
        public_worker_publish_report: true,
        public_worker_fail: true,
        public_worker_generic_finish_denied: true,
        legacy_worker_store_denied: true,
        legacy_worker_generic_finish_denied: true,
        legacy_worker_private_complete: true,
        api_read_status: true,
        reader_read_status: false,
        api_direct_select: false,
        reader_direct_select: false,
        public_worker_direct_select: false,
        public_worker_direct_insert: false,
        public_worker_direct_mutation: false,
        api_can_select_public_target_url: false,
        public_worker_is_read_member: false,
      });

      const admitted = await targetPool.query<{ outcome: string; job_id: string }>(
        "SELECT * FROM public.ds_enqueue_public_audit($1, $2)",
        [hostname, `https://${hostname}/`],
      );
      const duplicate = await targetPool.query<{ outcome: string; job_id: string }>(
        "SELECT * FROM public.ds_enqueue_public_audit($1, $2)",
        [hostname, `https://${hostname}/path`],
      );
      expect(admitted.rows[0]?.outcome).toBe("queued");
      expect(duplicate.rows[0]).toEqual({ outcome: "queued", job_id: admitted.rows[0]?.job_id });
      const newDomain = await targetAdminPool.query<{ enrollment: string; profile_version: string }>(
        "SELECT enrollment, profile_version FROM public.ds_domains WHERE hostname = $1",
        [hostname],
      );
      expect(newDomain.rows[0]).toEqual({ enrollment: "on_demand", profile_version: "public-audit-v1" });
      const publicStatus = await targetPool.query<{ job_id: string; state: string; started_at: Date | null; progress_json: unknown }>(
        "SELECT job_id, state, started_at, progress_json FROM public.ds_read_public_audit_job($1, $2)",
        [hostname, admitted.rows[0]?.job_id],
      );
      expect(publicStatus.rows[0]).toMatchObject({
        job_id: admitted.rows[0]?.job_id,
        state: "queued",
        started_at: null,
        progress_json: null,
      });
      await expect(targetPool.query("SELECT * FROM public.ds_public_audit_jobs WHERE hostname = $1", [hostname])).rejects.toThrow();
      const wrongHostStatus = await targetPool.query(
        "SELECT * FROM public.ds_read_public_audit_job($1, $2)",
        ["wrong.example.org", admitted.rows[0]?.job_id],
      );
      expect(wrongHostStatus.rows).toHaveLength(0);

      await expect(targetPool.query(
        "SELECT * FROM public.ds_enqueue_public_audit($1, $2)",
        [hostname, `https://other.example.org/`],
      )).rejects.toThrow("invalid_public_audit_admission");
      await expect(targetPool.query(
        "SELECT * FROM public.ds_enqueue_public_audit($1, $2)",
        [hostname, `https://${hostname}/?token=redacted`],
      )).rejects.toThrow("invalid_public_audit_admission");
      await expect(workerPool.query(
        "SELECT * FROM public.ds_claim_next_public_audit(30000)",
      )).rejects.toThrow();
      const legacyClaim = await workerPool.query("SELECT * FROM public.ds_claim_next_scan(30000)");
      expect(legacyClaim.rows).toHaveLength(0);

      await targetAdminPool.query("SET ROLE ds_public_worker");
      const claimed = await targetAdminPool.query<{
        job_id: string;
        lease_token: string;
        profile_version: string;
        target_url: string;
      }>("SELECT * FROM public.ds_claim_next_public_audit(30000)");
      expect(claimed.rows[0]).toMatchObject({
        job_id: admitted.rows[0]?.job_id,
        profile_version: "public-audit-v1",
        target_url: `https://${hostname}/`,
      });
      const leaseToken = claimed.rows[0]?.lease_token;
      expect(leaseToken).toBeTruthy();
      await targetAdminPool.query("RESET ROLE");
      const claimedStatus = await targetPool.query<{ state: string; started_at: Date | null; progress_json: unknown }>(
        "SELECT state, started_at, progress_json FROM public.ds_read_public_audit_job($1, $2)",
        [hostname, admitted.rows[0]?.job_id],
      );
      expect(claimedStatus.rows[0]).toEqual({
        state: "running",
        started_at: expect.any(Date),
        progress_json: { stage: "target_resolution", code: "started" },
      });

      await targetAdminPool.query("SET ROLE ds_public_worker");
      const progress = await targetAdminPool.query<{ ds_update_public_audit_progress: boolean }>(
        "SELECT public.ds_update_public_audit_progress($1, $2, $3::jsonb)",
        [admitted.rows[0]?.job_id, leaseToken, JSON.stringify({ stage: "capture", code: "started" })],
      );
      const rejectedProgress = await targetAdminPool.query<{ ds_update_public_audit_progress: boolean }>(
        "SELECT public.ds_update_public_audit_progress($1, $2, $3::jsonb)",
        [admitted.rows[0]?.job_id, randomUUID(), JSON.stringify({ stage: "capture", code: "started" })],
      );
      expect(progress.rows[0]?.ds_update_public_audit_progress).toBe(true);
      expect(rejectedProgress.rows[0]?.ds_update_public_audit_progress).toBe(false);
      const progressStatus = await targetPool.query<{ progress_json: unknown }>(
        "SELECT progress_json FROM public.ds_read_public_audit_job($1, $2)",
        [hostname, admitted.rows[0]?.job_id],
      );
      expect(progressStatus.rows[0]?.progress_json).toEqual({ stage: "capture", code: "started" });
      await expect(targetAdminPool.query(
        "SELECT public.ds_update_public_audit_progress($1, $2, $3::jsonb)",
        [admitted.rows[0]?.job_id, leaseToken, JSON.stringify({ stage: "capture", code: "started", text: "secret" })],
      )).rejects.toThrow("invalid_public_audit_progress");
      await targetAdminPool.query("RESET ROLE");
      await targetAdminPool.query("SET SESSION AUTHORIZATION ds_public_worker");
      await expect(targetAdminPool.query(
        "SELECT public.ds_finish_public_audit($1, $2, $3::text, NULL, NULL, NULL)",
        [admitted.rows[0]?.job_id, leaseToken, null],
      )).rejects.toThrow(/permission denied/u);
      await targetAdminPool.query("RESET SESSION AUTHORIZATION");
      await targetAdminPool.query("SET ROLE ds_public_worker");
      await expect(targetAdminPool.query(
        "SELECT public.ds_fail_public_audit($1, $2, $3)",
        [admitted.rows[0]?.job_id, leaseToken, "raw exception"],
      )).rejects.toThrow("invalid_public_audit_failure_code");
      const finished = await targetAdminPool.query<{ ds_fail_public_audit: boolean }>(
        "SELECT public.ds_fail_public_audit($1, $2, $3)",
        [admitted.rows[0]?.job_id, leaseToken, "capture_failed"],
      );
      expect(finished.rows[0]?.ds_fail_public_audit).toBe(true);
      const staleFinish = await targetAdminPool.query<{ ds_fail_public_audit: boolean }>(
        "SELECT public.ds_fail_public_audit($1, $2, $3)",
        [admitted.rows[0]?.job_id, leaseToken, "capture_failed"],
      );
      expect(staleFinish.rows[0]?.ds_fail_public_audit).toBe(false);
      await targetAdminPool.query("RESET ROLE");
      const terminalStatus = await targetPool.query<{ state: string; started_at: Date | null; finished_at: Date | null }>(
        "SELECT state, started_at, finished_at FROM public.ds_read_public_audit_job($1, $2)",
        [hostname, admitted.rows[0]?.job_id],
      );
      expect(terminalStatus.rows[0]).toMatchObject({
        state: "failed",
        started_at: expect.any(Date),
        finished_at: expect.any(Date),
      });
      await targetAdminPool.query("DELETE FROM public.ds_public_audit_jobs WHERE hostname = $1", [hostname]);
      await targetAdminPool.query("DELETE FROM public.ds_domains WHERE hostname = $1", [hostname]);

      const monitoredHost = `monitored-${randomUUID().replaceAll("-", "")}.example.org`;
      await targetAdminPool.query(
        "INSERT INTO public.ds_domains(hostname, enrollment, profile_version) VALUES ($1, 'monitored', 'domain-v5')",
        [monitoredHost],
      );
      const monitoredAdmission = await targetPool.query<{ outcome: string; job_id: string }>(
        "SELECT * FROM public.ds_enqueue_public_audit($1, $2)",
        [monitoredHost, `https://${monitoredHost}/`],
      );
      const monitoredDomain = await targetAdminPool.query<{ enrollment: string; profile_version: string }>(
        "SELECT enrollment, profile_version FROM public.ds_domains WHERE hostname = $1",
        [monitoredHost],
      );
      expect(monitoredAdmission.rows[0]?.outcome).toBe("queued");
      expect(monitoredDomain.rows[0]).toEqual({ enrollment: "monitored", profile_version: "domain-v5" });
      await targetAdminPool.query("DELETE FROM public.ds_public_audit_jobs WHERE hostname = $1", [monitoredHost]);
      await targetAdminPool.query("DELETE FROM public.ds_domains WHERE hostname = $1", [monitoredHost]);

      const recoveryHost = `recover-${randomUUID().replaceAll("-", "")}.example.org`;
      await targetAdminPool.query(
        "INSERT INTO public.ds_domains(hostname, enrollment, profile_version) VALUES ($1, 'on_demand', 'public-audit-v1')",
        [recoveryHost],
      );
      const recoveryAdmission = await targetPool.query<{ job_id: string }>(
        "SELECT * FROM public.ds_enqueue_public_audit($1, $2)",
        [recoveryHost, `https://${recoveryHost}/`],
      );
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await targetAdminPool.query("SET ROLE ds_public_worker");
        const lease = await targetAdminPool.query<{ lease_token: string }>(
          "SELECT * FROM public.ds_claim_next_public_audit(30000)",
        );
        const token = lease.rows.find((row) => row.lease_token)?.lease_token;
        expect(token).toBeTruthy();
        await targetAdminPool.query("RESET ROLE");
        await targetAdminPool.query(
          "UPDATE public.ds_public_audit_jobs SET lease_until = now() - interval '1 second' WHERE id = $1",
          [recoveryAdmission.rows[0]?.job_id],
        );
        await targetAdminPool.query("SET ROLE ds_public_worker");
        const recovered = await targetAdminPool.query<{ ds_recover_expired_public_audits: number }>(
          "SELECT public.ds_recover_expired_public_audits(1)",
        );
        expect(recovered.rows[0]?.ds_recover_expired_public_audits).toBe(1);
        await targetAdminPool.query("RESET ROLE");
      }
      const terminal = await targetAdminPool.query<{ state: string; public_error_code: string }>(
        "SELECT state, public_error_code FROM public.ds_public_audit_jobs WHERE id = $1",
        [recoveryAdmission.rows[0]?.job_id],
      );
      expect(terminal.rows[0]).toEqual({ state: "failed", public_error_code: "lease_expired" });
      await targetAdminPool.query("DELETE FROM public.ds_public_audit_jobs WHERE hostname = $1", [recoveryHost]);
      await targetAdminPool.query("DELETE FROM public.ds_domains WHERE hostname = $1", [recoveryHost]);

      const capacityHosts = Array.from({ length: 11 }, () => `capacity-${randomUUID().replaceAll("-", "")}.example.org`);
      for (const host of capacityHosts) {
        const admission = await targetPool.query<{ outcome: string }>(
          "SELECT * FROM public.ds_enqueue_public_audit($1, $2)",
          [host, `https://${host}/`],
        );
        expect(admission.rows[0]?.outcome).toBe(host === capacityHosts[10] ? "capacity_reached" : "queued");
      }
      await targetAdminPool.query("DELETE FROM public.ds_public_audit_jobs WHERE hostname = ANY($1::text[])", [capacityHosts]);
      await targetAdminPool.query("DELETE FROM public.ds_domains WHERE hostname = ANY($1::text[])", [capacityHosts]);

      const optedOutHost = `excluded-${randomUUID().replaceAll("-", "")}.example.org`;
      await targetAdminPool.query(
        "INSERT INTO public.ds_domains(hostname, enrollment, profile_version, opted_out_at) VALUES ($1, 'on_demand', 'public-audit-v1', now())",
        [optedOutHost],
      );
      await expect(targetPool.query(
        "SELECT * FROM public.ds_enqueue_public_audit($1, $2)",
        [optedOutHost, `https://${optedOutHost}/`],
      )).rejects.toThrow("public_audit_domain_unavailable");
      await targetAdminPool.query("DELETE FROM public.ds_domains WHERE hostname = $1", [optedOutHost]);
    });

    it("authenticates the public worker using only public queue capabilities", async () => {
      if (!publicWorkerPool) return;
      const state = await publicWorkerPool.query(
        `SELECT current_user AS current_user,
          has_function_privilege(current_user, 'public.ds_claim_next_public_audit(integer)', 'EXECUTE') AS can_claim_public,
          has_function_privilege(current_user, 'public.ds_publish_public_audit_report_under_lease(uuid,uuid,jsonb)', 'EXECUTE') AS can_publish_public,
          NOT has_function_privilege(current_user, 'public.ds_claim_next_scan(integer)', 'EXECUTE') AS cannot_claim_private,
          NOT (has_table_privilege(current_user, 'public.ds_public_audit_jobs', 'SELECT')
            OR has_table_privilege(current_user, 'public.ds_public_audit_jobs', 'INSERT')
            OR has_table_privilege(current_user, 'public.ds_public_audit_jobs', 'UPDATE')
            OR has_table_privilege(current_user, 'public.ds_public_audit_jobs', 'DELETE')
            OR has_table_privilege(current_user, 'public.ds_public_audit_jobs', 'TRUNCATE')) AS cannot_access_queue_table`,
      );
      expect(state.rows[0]).toEqual({
        current_user: "ds_public_worker_login",
        can_claim_public: true,
        can_publish_public: true,
        cannot_claim_private: true,
        cannot_access_queue_table: true,
      });
    });

    it("binds a successful terminal job to the runId in its persisted report", async () => {
      if (!targetAdminPool || !targetPool) return;
      const hostname = `run-binding-${randomUUID().replaceAll("-", "")}.example.org`;
      await targetAdminPool.query(
        "INSERT INTO public.ds_domains(hostname, enrollment, profile_version) VALUES ($1, 'on_demand', 'public-audit-v1')",
        [hostname],
      );
      const admission = await targetPool.query<{ job_id: string }>(
        "SELECT * FROM public.ds_enqueue_public_audit($1, $2)",
        [hostname, `https://${hostname}/`],
      );
      await targetAdminPool.query("SET ROLE ds_public_worker");
      const claim = await targetAdminPool.query<{ job_id: string; lease_token: string }>(
        "SELECT * FROM public.ds_claim_next_public_audit(30000)",
      );
      const claimedJob = claim.rows.find((row) => row.job_id === admission.rows[0]?.job_id);
      expect(claimedJob?.lease_token).toBeTruthy();

      const reportId = randomUUID();
      const report = publicAuditPublishedReportFixture({ reportId, hostname });
      const reportStore = new PostgresPublicAuditReportStore(targetAdminPool);
      try {
        await targetAdminPool.query("RESET ROLE");
        await targetAdminPool.query("SET SESSION AUTHORIZATION ds_public_worker");
        await expect(targetAdminPool.query(
          "SELECT public.ds_store_public_audit_report($1::jsonb)",
          [JSON.stringify(report)],
        )).rejects.toThrow(/permission denied/u);
        const genericFinishAcl = await targetAdminPool.query<{ can_finish: boolean }>(
          `SELECT has_function_privilege('ds_public_worker',
             'public.ds_finish_public_audit(uuid,uuid,text,text,uuid,uuid)', 'EXECUTE') AS can_finish`,
        );
        expect(genericFinishAcl.rows[0]?.can_finish).toBe(false);
        await targetAdminPool.query("RESET SESSION AUTHORIZATION");
        await targetAdminPool.query("SET ROLE ds_public_worker");
        await expect(reportStore.publishUnderLease(admission.rows[0]!.job_id, claimedJob!.lease_token, {
          ...publicAuditPublishedReportFixture({ reportId: randomUUID(), hostname: "other.example.org" }),
        })).rejects.toThrow("public_audit_publish_host_mismatch");
        await expect(reportStore.publishUnderLease(admission.rows[0]!.job_id, claimedJob!.lease_token, report))
          .resolves.toBe(reportId);
        await expect(reportStore.publishUnderLease(admission.rows[0]!.job_id, claimedJob!.lease_token, report))
          .resolves.toBe(reportId);
      } finally {
        await targetAdminPool.query("RESET ROLE");
      }

      const terminal = await targetAdminPool.query<{ state: string; report_id: string; run_id: string }>(
        "SELECT state, report_id, run_id FROM public.ds_public_audit_jobs WHERE hostname = $1 AND id = $2",
        [hostname, admission.rows[0]?.job_id],
      );
      expect(terminal.rows[0]).toMatchObject({
        state: "complete",
        report_id: reportId,
      });
      const storedReport = await targetPool.query<{ report_json: { runId: string } }>(
        "SELECT report_json FROM public.ds_read_public_audit_report($1)",
        [reportId],
      );
      expect(terminal.rows[0]?.run_id).toBe(storedReport.rows[0]?.report_json.runId);
    });

    it("applies column-scoped runtime grants and does not grant schema ownership to the API", async () => {
      const access = await targetPool?.query<{
        api_can_select_public_columns: boolean;
        api_cannot_read_evidence: boolean;
        api_can_read_public_evidence: boolean;
        api_can_read_privacy_assessment: boolean;
        api_can_read_public_policy_assessment: boolean;
        api_cannot_read_privacy_created_at: boolean;
        worker_cannot_read_privacy_assessment: boolean;
        worker_cannot_read_public_policy_assessment: boolean;
        api_cannot_read_lease_token: boolean;
        api_cannot_select_all_metrics: boolean;
        api_can_read_public_audit_progress: boolean;
        api_cannot_read_refresh_mode: boolean;
        api_cannot_update_refresh_mode: boolean;
        api_cannot_insert_jobs: boolean;
        api_cannot_insert_domains: boolean;
        api_can_issue_badges: boolean;
        api_can_revoke_badges: boolean;
        api_cannot_change_badge_expiry: boolean;
        api_can_execute_scan_admission: boolean;
        api_can_execute_on_demand_request: boolean;
        api_can_execute_target_url_request: boolean;
        worker_cannot_execute_scan_admission: boolean;
        worker_cannot_execute_on_demand_request: boolean;
        worker_cannot_execute_target_url_request: boolean;
        retention_cannot_execute_scan_admission: boolean;
        public_cannot_execute_scan_admission: boolean;
        public_cannot_execute_on_demand_request: boolean;
        api_cannot_create_objects: boolean;
        api_is_not_table_owner: boolean;
      }>(
        `SELECT
         has_column_privilege('ds_api', 'public.ds_check_results', 'summary', 'SELECT') AS api_can_select_public_columns,
         NOT has_column_privilege('ds_api', 'public.ds_check_results', 'evidence_json', 'SELECT') AS api_cannot_read_evidence,
         has_table_privilege('ds_api', 'public.ds_public_check_results', 'SELECT') AS api_can_read_public_evidence,
         has_column_privilege('ds_api', 'public.ds_scan_privacy_assessments', 'run_id', 'SELECT')
           AND has_column_privilege('ds_api', 'public.ds_scan_privacy_assessments', 'assessment_json', 'SELECT') AS api_can_read_privacy_assessment,
         has_column_privilege('ds_api', 'public.ds_scan_public_policy_transparency', 'run_id', 'SELECT')
           AND has_column_privilege('ds_api', 'public.ds_scan_public_policy_transparency', 'assessment_json', 'SELECT') AS api_can_read_public_policy_assessment,
         NOT has_column_privilege('ds_api', 'public.ds_scan_privacy_assessments', 'created_at', 'SELECT') AS api_cannot_read_privacy_created_at,
         NOT has_table_privilege('ds_worker', 'public.ds_scan_privacy_assessments', 'SELECT') AS worker_cannot_read_privacy_assessment,
         NOT has_table_privilege('ds_worker', 'public.ds_scan_public_policy_transparency', 'SELECT') AS worker_cannot_read_public_policy_assessment,
         NOT has_column_privilege('ds_api', 'public.ds_scan_jobs', 'lease_token', 'SELECT') AS api_cannot_read_lease_token,
         has_column_privilege('ds_api', 'public.ds_scan_jobs', 'progress_json', 'SELECT') AS api_can_read_public_audit_progress,
         NOT has_column_privilege('ds_api', 'public.ds_scan_admission_epoch', 'allow_fresh_report_refresh', 'SELECT') AS api_cannot_read_refresh_mode,
         NOT has_column_privilege('ds_api', 'public.ds_scan_admission_epoch', 'allow_fresh_report_refresh', 'UPDATE') AS api_cannot_update_refresh_mode,
         has_column_privilege('ds_api', 'public.ds_scan_jobs', 'target_url', 'SELECT') AS api_can_read_active_target_url,
         NOT has_table_privilege('ds_api', 'public.ds_scan_metrics', 'SELECT') AS api_cannot_select_all_metrics,
         NOT has_column_privilege('ds_api', 'public.ds_scan_jobs', 'hostname', 'INSERT') AS api_cannot_insert_jobs,
         NOT has_table_privilege('ds_api', 'public.ds_domains', 'INSERT') AS api_cannot_insert_domains,
         has_table_privilege('ds_api', 'public.ds_report_badges', 'INSERT') AS api_can_issue_badges,
         has_column_privilege('ds_api', 'public.ds_report_badges', 'revoked_at', 'UPDATE') AS api_can_revoke_badges,
         NOT has_column_privilege('ds_api', 'public.ds_report_badges', 'expires_at', 'UPDATE') AS api_cannot_change_badge_expiry,
         has_function_privilege('ds_api', 'public.ds_ensure_fresh_scan(text,text,text)', 'EXECUTE') AS api_can_execute_scan_admission,
         has_function_privilege('ds_api', 'public.ds_request_on_demand_scan(text)', 'EXECUTE') AS api_can_execute_on_demand_request,
         has_function_privilege('ds_api', 'public.ds_request_on_demand_target_scan(text,text)', 'EXECUTE') AS api_can_execute_target_url_request,
         NOT has_function_privilege('ds_worker', 'public.ds_ensure_fresh_scan(text,text,text)', 'EXECUTE') AS worker_cannot_execute_scan_admission,
         NOT has_function_privilege('ds_worker', 'public.ds_request_on_demand_scan(text)', 'EXECUTE') AS worker_cannot_execute_on_demand_request,
         NOT has_function_privilege('ds_worker', 'public.ds_request_on_demand_target_scan(text,text)', 'EXECUTE') AS worker_cannot_execute_target_url_request,
         NOT has_function_privilege('ds_retention', 'public.ds_ensure_fresh_scan(text,text,text)', 'EXECUTE') AS retention_cannot_execute_scan_admission,
         NOT EXISTS (
           SELECT 1 FROM pg_proc AS procedure
           CROSS JOIN LATERAL aclexplode(coalesce(procedure.proacl, acldefault('f', procedure.proowner))) AS privilege
           WHERE procedure.oid = 'public.ds_ensure_fresh_scan(text,text,text)'::regprocedure
             AND privilege.grantee = 0 AND privilege.privilege_type = 'EXECUTE'
         ) AS public_cannot_execute_scan_admission,
         NOT EXISTS (
           SELECT 1 FROM pg_proc AS routine
           CROSS JOIN LATERAL aclexplode(coalesce(routine.proacl, acldefault('f', routine.proowner))) AS privilege
           WHERE routine.oid = 'public.ds_request_on_demand_scan(text)'::regprocedure
             AND privilege.grantee = 0 AND privilege.privilege_type = 'EXECUTE'
         ) AS public_cannot_execute_on_demand_request,
         NOT has_schema_privilege('ds_api', 'public', 'CREATE') AS api_cannot_create_objects,
         NOT EXISTS (
           SELECT 1 FROM pg_class AS relation
           JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
           JOIN pg_roles AS owner ON owner.oid = relation.relowner
           WHERE namespace.nspname = 'public' AND relation.relkind IN ('r', 'p')
             AND owner.rolname = 'ds_api'
         ) AS api_is_not_table_owner`,
      );
      expect(access?.rows[0]).toEqual({
        api_can_select_public_columns: true,
        api_cannot_read_evidence: true,
        api_can_read_public_evidence: true,
        api_can_read_privacy_assessment: true,
        api_can_read_public_policy_assessment: true,
        api_cannot_read_privacy_created_at: true,
        worker_cannot_read_privacy_assessment: true,
        worker_cannot_read_public_policy_assessment: true,
        api_cannot_read_lease_token: true,
        api_can_read_public_audit_progress: true,
        api_cannot_read_refresh_mode: true,
        api_cannot_update_refresh_mode: true,
        api_can_read_active_target_url: true,
        api_cannot_select_all_metrics: true,
        api_cannot_insert_jobs: true,
        api_cannot_insert_domains: true,
        api_can_issue_badges: true,
        api_can_revoke_badges: true,
        api_cannot_change_badge_expiry: true,
        api_can_execute_scan_admission: true,
        api_can_execute_on_demand_request: true,
        api_can_execute_target_url_request: true,
        worker_cannot_execute_scan_admission: true,
        worker_cannot_execute_on_demand_request: true,
        worker_cannot_execute_target_url_request: true,
        retention_cannot_execute_scan_admission: true,
        public_cannot_execute_scan_admission: true,
        public_cannot_execute_on_demand_request: true,
        api_cannot_create_objects: true,
        api_is_not_table_owner: true,
      });
      const refreshMode = await targetAdminPool?.query<{ enabled: boolean }>(
        "SELECT allow_fresh_report_refresh AS enabled FROM public.ds_scan_admission_epoch WHERE singleton IS TRUE",
      );
      expect(refreshMode?.rows[0]?.enabled).toBe(false);
    });

    it("grants the worker only its bounded lease, progress, and report functions", async () => {
      const access = await workerPool?.query<{
        can_claim: boolean;
        can_renew: boolean;
        can_recover: boolean;
        can_fail: boolean;
        can_complete: boolean;
        can_complete_privacy: boolean;
        can_update_progress: boolean;
        can_complete_public_policy: boolean;
        can_purge_reports: boolean;
        can_read_reports: boolean;
        can_write_reports: boolean;
        can_update_jobs: boolean;
        can_create_objects: boolean;
      }>(
        `SELECT
         has_function_privilege(current_user, 'public.ds_claim_next_scan(integer)', 'EXECUTE') AS can_claim,
         has_function_privilege(current_user, 'public.ds_renew_scan_lease(uuid,uuid,integer)', 'EXECUTE') AS can_renew,
         has_function_privilege(current_user, 'public.ds_recover_expired_scan_leases(integer)', 'EXECUTE') AS can_recover,
         has_function_privilege(current_user, 'public.ds_fail_scan(uuid,uuid,text,integer,jsonb)', 'EXECUTE') AS can_fail,
         has_function_privilege(current_user, 'public.ds_complete_scan(uuid,uuid,timestamptz,text,timestamptz,text,jsonb,jsonb,jsonb)', 'EXECUTE') AS can_complete,
         has_function_privilege(current_user, 'public.ds_complete_scan_with_privacy(uuid,uuid,timestamptz,text,timestamptz,text,jsonb,jsonb,jsonb,jsonb)', 'EXECUTE') AS can_complete_privacy,
         has_function_privilege(current_user, 'public.ds_update_scan_progress(uuid,uuid,jsonb)', 'EXECUTE') AS can_update_progress,
         has_function_privilege(current_user, 'public.ds_complete_scan_with_transparency(uuid,uuid,timestamptz,text,timestamptz,text,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)', 'EXECUTE') AS can_complete_public_policy,
         has_function_privilege(current_user, 'public.ds_purge_expired_reports(timestamptz)', 'EXECUTE') AS can_purge_reports,
         has_table_privilege(current_user, 'public.ds_scan_runs', 'SELECT') AS can_read_reports,
         has_table_privilege(current_user, 'public.ds_scan_runs', 'INSERT') AS can_write_reports,
         has_table_privilege(current_user, 'public.ds_scan_jobs', 'UPDATE') AS can_update_jobs,
         has_schema_privilege(current_user, 'public', 'CREATE') AS can_create_objects`,
      );
      expect(access?.rows[0]).toEqual({
        can_claim: true,
        can_renew: true,
        can_recover: true,
        can_fail: true,
        can_complete: false,
        can_complete_privacy: true,
        can_update_progress: true,
        can_complete_public_policy: true,
        can_purge_reports: false,
        can_read_reports: false,
        can_write_reports: false,
        can_update_jobs: false,
        can_create_objects: false,
      });
    });

    it("grants the retention role only the bounded report purge function", async () => {
      const access = await retentionPool?.query<{
        can_purge_reports: boolean;
        can_purge_inactive_public_reports: boolean;
        can_enqueue_due_certification_scans: boolean;
        can_execute_worker_functions: boolean;
        can_read_reports: boolean;
        can_write_reports: boolean;
        can_create_objects: boolean;
      }>(
        `SELECT
         has_function_privilege(current_user, 'public.ds_purge_expired_reports(timestamptz)', 'EXECUTE') AS can_purge_reports,
         has_function_privilege(current_user, 'public.ds_purge_inactive_public_reports(timestamptz)', 'EXECUTE') AS can_purge_inactive_public_reports,
         has_function_privilege(current_user, 'public.ds_enqueue_due_certification_scans(timestamptz)', 'EXECUTE') AS can_enqueue_due_certification_scans,
         (has_function_privilege(current_user, 'public.ds_claim_next_scan(integer)', 'EXECUTE')
           OR has_function_privilege(current_user, 'public.ds_renew_scan_lease(uuid,uuid,integer)', 'EXECUTE')
           OR has_function_privilege(current_user, 'public.ds_recover_expired_scan_leases(integer)', 'EXECUTE')
           OR has_function_privilege(current_user, 'public.ds_update_scan_progress(uuid,uuid,jsonb)', 'EXECUTE')
           OR has_function_privilege(current_user, 'public.ds_fail_scan(uuid,uuid,text,integer,jsonb)', 'EXECUTE')
           OR has_function_privilege(current_user, 'public.ds_complete_scan(uuid,uuid,timestamptz,text,timestamptz,text,jsonb,jsonb,jsonb)', 'EXECUTE')
           OR has_function_privilege(current_user, 'public.ds_complete_scan_with_transparency(uuid,uuid,timestamptz,text,timestamptz,text,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)', 'EXECUTE')) AS can_execute_worker_functions,
         has_table_privilege(current_user, 'public.ds_scan_runs', 'SELECT') AS can_read_reports,
         (has_table_privilege(current_user, 'public.ds_scan_runs', 'INSERT')
           OR has_table_privilege(current_user, 'public.ds_scan_runs', 'UPDATE')
           OR has_table_privilege(current_user, 'public.ds_scan_runs', 'DELETE')
           OR has_table_privilege(current_user, 'public.ds_scan_runs', 'TRUNCATE')) AS can_write_reports,
         has_schema_privilege(current_user, 'public', 'CREATE') AS can_create_objects`,
      );
      expect(access?.rows[0]).toEqual({
        can_purge_reports: true,
        can_purge_inactive_public_reports: true,
        can_enqueue_due_certification_scans: true,
        can_execute_worker_functions: false,
        can_read_reports: false,
        can_write_reports: false,
        can_create_objects: false,
      });
    });

    it("isolates public-audit storage behind worker, API and retention functions", async () => {
      const access = await targetAdminPool?.query(
        `SELECT
         NOT has_function_privilege('ds_worker', 'public.ds_store_public_audit_report(jsonb)', 'EXECUTE') AS worker_cannot_store,
         NOT has_function_privilege('ds_public_worker', 'public.ds_store_public_audit_report(jsonb)', 'EXECUTE') AS public_worker_cannot_store,
         NOT has_function_privilege('ds_public_worker', 'public.ds_store_public_audit_report_v2(jsonb)', 'EXECUTE') AS public_worker_cannot_store_v2,
         has_function_privilege('ds_public_worker', 'public.ds_publish_public_audit_report_under_lease(uuid,uuid,jsonb)', 'EXECUTE') AS public_worker_can_publish,
         has_function_privilege('ds_public_worker', 'public.ds_publish_public_audit_report_v2_under_lease(uuid,uuid,jsonb)', 'EXECUTE') AS public_worker_can_publish_v2,
         has_function_privilege('ds_public_worker', 'public.ds_fail_public_audit(uuid,uuid,text)', 'EXECUTE') AS public_worker_can_fail,
         NOT has_function_privilege('ds_public_worker', 'public.ds_finish_public_audit(uuid,uuid,text,text,uuid,uuid)', 'EXECUTE') AS public_worker_cannot_generic_finish,
         NOT has_function_privilege('ds_worker', 'public.ds_finish_public_audit(uuid,uuid,text,text,uuid,uuid)', 'EXECUTE') AS worker_cannot_generic_finish,
         has_function_privilege('ds_worker', 'public.ds_complete_scan_with_privacy(uuid,uuid,timestamptz,text,timestamptz,text,jsonb,jsonb,jsonb,jsonb)', 'EXECUTE') AS worker_can_complete_private,
         NOT EXISTS (SELECT 1 FROM pg_proc AS p
           WHERE p.oid IN (
             'public.ds_publish_public_audit_report_under_lease(uuid,uuid,jsonb)'::regprocedure,
             'public.ds_publish_public_audit_report_v2_under_lease(uuid,uuid,jsonb)'::regprocedure,
             'public.ds_fail_public_audit(uuid,uuid,text)'::regprocedure
           ) AND pg_get_userbyid(p.proowner) <> 'ds_migrator') AS atomic_functions_owned_by_migrator,
         NOT has_function_privilege('ds_worker', 'public.ds_read_public_audit_report(uuid)', 'EXECUTE') AS worker_cannot_read,
         NOT (has_table_privilege('ds_worker', 'public.ds_public_audit_reports', 'SELECT')
           OR has_table_privilege('ds_worker', 'public.ds_public_audit_reports', 'INSERT')
           OR has_table_privilege('ds_worker', 'public.ds_public_audit_reports', 'UPDATE')
           OR has_table_privilege('ds_worker', 'public.ds_public_audit_reports', 'DELETE')
           OR has_table_privilege('ds_worker', 'public.ds_public_audit_reports', 'TRUNCATE')) AS worker_cannot_access_table,
         has_function_privilege('ds_api', 'public.ds_read_public_audit_report(uuid)', 'EXECUTE') AS api_can_read,
         has_function_privilege('ds_api', 'public.ds_read_public_audit_history(text,integer)', 'EXECUTE') AS api_can_read_history,
         NOT has_function_privilege('ds_api', 'public.ds_store_public_audit_report(jsonb)', 'EXECUTE') AS api_cannot_store,
         NOT has_function_privilege('ds_api', 'public.ds_store_public_audit_report_v2(jsonb)', 'EXECUTE') AS api_cannot_store_v2,
         NOT (has_table_privilege('ds_api', 'public.ds_public_audit_reports', 'SELECT')
           OR has_table_privilege('ds_api', 'public.ds_public_audit_reports', 'INSERT')
           OR has_table_privilege('ds_api', 'public.ds_public_audit_reports', 'UPDATE')
           OR has_table_privilege('ds_api', 'public.ds_public_audit_reports', 'DELETE')
           OR has_table_privilege('ds_api', 'public.ds_public_audit_reports', 'TRUNCATE')) AS api_cannot_access_table,
         has_function_privilege('ds_retention', 'public.ds_purge_inactive_public_reports(timestamptz)', 'EXECUTE') AS retention_can_purge,
         NOT (has_table_privilege('ds_retention', 'public.ds_public_audit_reports', 'SELECT')
           OR has_table_privilege('ds_retention', 'public.ds_public_audit_reports', 'INSERT')
           OR has_table_privilege('ds_retention', 'public.ds_public_audit_reports', 'UPDATE')
           OR has_table_privilege('ds_retention', 'public.ds_public_audit_reports', 'DELETE')
           OR has_table_privilege('ds_retention', 'public.ds_public_audit_reports', 'TRUNCATE')) AS retention_cannot_access_table,
         NOT EXISTS (SELECT 1 FROM pg_proc AS p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) AS a
           WHERE p.oid = 'public.ds_store_public_audit_report(jsonb)'::regprocedure AND a.grantee = 0 AND a.privilege_type = 'EXECUTE') AS public_cannot_store,
         NOT EXISTS (SELECT 1 FROM pg_proc AS p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) AS a
           WHERE p.oid = 'public.ds_store_public_audit_report_v2(jsonb)'::regprocedure AND a.grantee = 0 AND a.privilege_type = 'EXECUTE') AS public_cannot_store_v2,
         NOT EXISTS (SELECT 1 FROM pg_proc AS p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) AS a
           WHERE p.oid = 'public.ds_read_public_audit_report(uuid)'::regprocedure AND a.grantee = 0 AND a.privilege_type = 'EXECUTE') AS public_cannot_read,
         NOT EXISTS (SELECT 1 FROM pg_proc AS p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) AS a
           WHERE p.oid = 'public.ds_read_public_audit_history(text,integer)'::regprocedure AND a.grantee = 0 AND a.privilege_type = 'EXECUTE') AS public_cannot_read_history`,
      );
      expect(access?.rows[0]).toEqual({
        worker_cannot_store: true,
        public_worker_cannot_store: true,
        public_worker_cannot_store_v2: true,
        public_worker_can_publish: true,
        public_worker_can_publish_v2: true,
        public_worker_can_fail: true,
        public_worker_cannot_generic_finish: true,
        worker_cannot_generic_finish: true,
        worker_can_complete_private: true,
        atomic_functions_owned_by_migrator: true,
        worker_cannot_read: true,
        worker_cannot_access_table: true,
        api_can_read: true,
        api_can_read_history: true,
        api_cannot_store: true,
        api_cannot_store_v2: true,
        api_cannot_access_table: true,
        retention_can_purge: true,
        retention_cannot_access_table: true,
        public_cannot_store: true,
        public_cannot_store_v2: true,
        public_cannot_read: true,
        public_cannot_read_history: true,
      });
    });

    it("is idempotent and leaves the expected migration state", async () => {
      if (!ADMIN_DATABASE_URL) return;
      await targetAdminPool?.query(
        `GRANT CONNECT ON DATABASE "${TARGET_DATABASE_NAME}" TO ds_public_worker`,
      );
      const epochBefore = await targetAdminPool?.query<{ advanced_at: Date }>(
        "SELECT advanced_at FROM public.ds_scan_admission_epoch WHERE singleton IS TRUE",
      );
      const targetUrl = new URL(ADMIN_DATABASE_URL);
      targetUrl.username = "ds_api";
      targetUrl.password = API_PASSWORD;
      targetUrl.pathname = `/${TARGET_DATABASE_NAME}`;
      const workerUrl = new URL(targetUrl);
      workerUrl.username = "ds_worker";
      workerUrl.password = WORKER_PASSWORD;
      const publicWorkerUrl = new URL(targetUrl);
      publicWorkerUrl.username = "ds_public_worker_login";
      publicWorkerUrl.password = PUBLIC_WORKER_PASSWORD;
      const retentionUrl = new URL(targetUrl);
      retentionUrl.username = "ds_retention";
      retentionUrl.password = RETENTION_PASSWORD;
      await provisionProductionDevelopmentSecurityDatabase({
        adminUrl: ADMIN_DATABASE_URL,
        apiDatabaseUrl: targetUrl.toString(),
        workerDatabaseUrl: workerUrl.toString(),
        publicWorkerDatabaseUrl: publicWorkerUrl.toString(),
        retentionDatabaseUrl: retentionUrl.toString(),
        databaseName: TARGET_DATABASE_NAME,
        migratorPassword: MIGRATOR_PASSWORD,
        tlsCa: TEST_CA,
        bootstrapEnabled: "1",
        testPostgresIsolated: TEST_OPT_IN,
      });
      const migrationCount = await targetAdminPool?.query(
        "SELECT count(*)::integer AS count FROM public.ds_schema_migrations",
      );
      expect(migrationCount?.rows[0]?.count).toBe(DEVELOPMENT_SECURITY_MIGRATION_COUNT);
      const staleGroupConnect = await targetAdminPool?.query<{ group_can_connect: boolean; login_can_connect: boolean }>(
        `SELECT
          has_database_privilege('ds_public_worker', $1, 'CONNECT') AS group_can_connect,
          has_database_privilege('ds_public_worker_login', $1, 'CONNECT') AS login_can_connect`,
        [TARGET_DATABASE_NAME],
      );
      expect(staleGroupConnect?.rows[0]).toEqual({
        group_can_connect: false,
        login_can_connect: true,
      });
      const epochAfter = await targetAdminPool?.query<{ advanced_at: Date }>(
        "SELECT advanced_at FROM public.ds_scan_admission_epoch WHERE singleton IS TRUE",
      );
      expect(epochAfter?.rows[0]?.advanced_at.getTime()).toBeGreaterThan(
        epochBefore?.rows[0]?.advanced_at.getTime() ?? 0,
      );
    });
  },
);
