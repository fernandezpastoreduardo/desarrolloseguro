import { Pool } from "pg";
import { buildTlsCertificateForensicsV1 } from "@desarrolloseguro/core";
import { runTlsCertificateForensicsPurge } from "./retention-scheduler.js";
import { PostgresTlsCertificateForensicsStore } from "./tls-certificate-forensics-store.js";
import { DEVELOPMENT_SECURITY_MIGRATION_COUNT } from "./run-migrations.js";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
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
const RETENTION_PASSWORD = "development-security-production-retention-test-only";
const ROLE_NAMES = ["ds_read", "ds_migrator", "ds_api", "ds_worker", "ds_retention"];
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
        await retentionPool?.end();
        await targetAdminPool?.end();
        if (targetDatabaseWasAbsent) {
          await adminPool.query(
            `DROP DATABASE IF EXISTS "${TARGET_DATABASE_NAME}"`,
          );
        }
        if (rolesWereAbsent) {
          await adminPool.query("REVOKE ds_read FROM ds_api");
          await adminPool.query(
            "DROP ROLE IF EXISTS ds_retention, ds_worker, ds_api, ds_read, ds_migrator",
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
        api_can_read_public_audit_v2_report: boolean;
        api_can_read_public_audit_v2_history: boolean;
        api_can_admit_public_audit: boolean;
        api_can_read_public_audit_job: boolean;
        api_cannot_claim_public_audit: boolean;
        api_cannot_update_public_audit: boolean;
        api_cannot_fail_public_audit: boolean;
        api_cannot_publish_public_audit: boolean;
        worker_cannot_execute_scan_admission: boolean;
        worker_cannot_execute_on_demand_request: boolean;
        worker_cannot_execute_target_url_request: boolean;
        worker_can_execute_public_audit_claim: boolean;
        worker_can_execute_public_audit_lease_renewal: boolean;
        worker_can_execute_public_audit_progress_update: boolean;
        worker_can_execute_public_audit_recovery: boolean;
        worker_can_execute_public_audit_failure: boolean;
        worker_can_execute_public_audit_publish_v2: boolean;
        worker_cannot_enqueue_public_audit: boolean;
        worker_cannot_finish_public_audit_directly: boolean;
        worker_cannot_mutate_public_audit_jobs: boolean;
        worker_cannot_mutate_public_audit_reports: boolean;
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
         has_function_privilege('ds_api', 'public.ds_read_public_audit_report(uuid)', 'EXECUTE') AS api_can_read_public_audit_v2_report,
         has_function_privilege('ds_api', 'public.ds_read_public_audit_v2_history(text,integer)', 'EXECUTE') AS api_can_read_public_audit_v2_history,
         has_function_privilege('ds_api', 'public.ds_enqueue_public_audit(text,text)', 'EXECUTE') AS api_can_admit_public_audit,
         has_function_privilege('ds_api', 'public.ds_read_public_audit_job(text,uuid)', 'EXECUTE') AS api_can_read_public_audit_job,
         NOT has_function_privilege('ds_api', 'public.ds_claim_next_public_audit(integer)', 'EXECUTE') AS api_cannot_claim_public_audit,
         NOT has_function_privilege('ds_api', 'public.ds_update_public_audit_progress(uuid,uuid,jsonb)', 'EXECUTE') AS api_cannot_update_public_audit,
         NOT has_function_privilege('ds_api', 'public.ds_fail_public_audit(uuid,uuid,text)', 'EXECUTE') AS api_cannot_fail_public_audit,
         NOT has_function_privilege('ds_api', 'public.ds_publish_public_audit_report_v2_under_lease(uuid,uuid,jsonb)', 'EXECUTE') AS api_cannot_publish_public_audit,
         NOT has_function_privilege('ds_worker', 'public.ds_ensure_fresh_scan(text,text,text)', 'EXECUTE') AS worker_cannot_execute_scan_admission,
         NOT has_function_privilege('ds_worker', 'public.ds_request_on_demand_scan(text)', 'EXECUTE') AS worker_cannot_execute_on_demand_request,
         NOT has_function_privilege('ds_worker', 'public.ds_request_on_demand_target_scan(text,text)', 'EXECUTE') AS worker_cannot_execute_target_url_request,
         has_function_privilege('ds_worker', 'public.ds_claim_next_public_audit(integer)', 'EXECUTE') AS worker_can_execute_public_audit_claim,
         has_function_privilege('ds_worker', 'public.ds_renew_public_audit_lease(uuid,uuid,integer)', 'EXECUTE') AS worker_can_execute_public_audit_lease_renewal,
         has_function_privilege('ds_worker', 'public.ds_update_public_audit_progress(uuid,uuid,jsonb)', 'EXECUTE') AS worker_can_execute_public_audit_progress_update,
         has_function_privilege('ds_worker', 'public.ds_recover_expired_public_audits(integer)', 'EXECUTE') AS worker_can_execute_public_audit_recovery,
         has_function_privilege('ds_worker', 'public.ds_fail_public_audit(uuid,uuid,text)', 'EXECUTE') AS worker_can_execute_public_audit_failure,
         has_function_privilege('ds_worker', 'public.ds_publish_public_audit_report_v2_under_lease(uuid,uuid,jsonb)', 'EXECUTE') AS worker_can_execute_public_audit_publish_v2,
         NOT has_function_privilege('ds_worker', 'public.ds_enqueue_public_audit(text,text)', 'EXECUTE') AS worker_cannot_enqueue_public_audit,
         NOT has_function_privilege('ds_worker', 'public.ds_finish_public_audit(uuid,uuid,text,text,uuid,uuid)', 'EXECUTE') AS worker_cannot_finish_public_audit_directly,
         NOT (
           has_table_privilege('ds_worker', 'public.ds_public_audit_jobs', 'INSERT') OR
           has_table_privilege('ds_worker', 'public.ds_public_audit_jobs', 'UPDATE') OR
           has_table_privilege('ds_worker', 'public.ds_public_audit_jobs', 'DELETE') OR
           has_table_privilege('ds_worker', 'public.ds_public_audit_jobs', 'TRUNCATE') OR
           has_any_column_privilege('ds_worker', 'public.ds_public_audit_jobs', 'INSERT') OR
           has_any_column_privilege('ds_worker', 'public.ds_public_audit_jobs', 'UPDATE')
         ) AS worker_cannot_mutate_public_audit_jobs,
         NOT (
           has_table_privilege('ds_worker', 'public.ds_public_audit_reports', 'INSERT') OR
           has_table_privilege('ds_worker', 'public.ds_public_audit_reports', 'UPDATE') OR
           has_table_privilege('ds_worker', 'public.ds_public_audit_reports', 'DELETE') OR
           has_table_privilege('ds_worker', 'public.ds_public_audit_reports', 'TRUNCATE') OR
           has_any_column_privilege('ds_worker', 'public.ds_public_audit_reports', 'INSERT') OR
           has_any_column_privilege('ds_worker', 'public.ds_public_audit_reports', 'UPDATE')
         ) AS worker_cannot_mutate_public_audit_reports,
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
        api_can_read_public_audit_v2_report: true,
        api_can_read_public_audit_v2_history: true,
        api_can_admit_public_audit: true,
        api_can_read_public_audit_job: true,
        api_cannot_claim_public_audit: true,
        api_cannot_update_public_audit: true,
        api_cannot_fail_public_audit: true,
        api_cannot_publish_public_audit: true,
        worker_cannot_execute_scan_admission: true,
        worker_cannot_execute_on_demand_request: true,
        worker_cannot_execute_target_url_request: true,
        worker_can_execute_public_audit_claim: true,
        worker_can_execute_public_audit_lease_renewal: true,
        worker_can_execute_public_audit_progress_update: true,
        worker_can_execute_public_audit_recovery: true,
        worker_can_execute_public_audit_failure: true,
        worker_can_execute_public_audit_publish_v2: true,
        worker_cannot_enqueue_public_audit: true,
        worker_cannot_finish_public_audit_directly: true,
        worker_cannot_mutate_public_audit_jobs: true,
        worker_cannot_mutate_public_audit_reports: true,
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
        can_purge_tls_certificate_forensics: boolean;
        can_touch_tls_certificate_forensics_table: boolean;
        can_execute_worker_functions: boolean;
        can_read_reports: boolean;
        can_write_reports: boolean;
        can_create_objects: boolean;
      }>(
        `SELECT
         has_function_privilege(current_user, 'public.ds_purge_expired_reports(timestamptz)', 'EXECUTE') AS can_purge_reports,
         has_function_privilege(current_user, 'public.ds_purge_inactive_public_reports(timestamptz)', 'EXECUTE') AS can_purge_inactive_public_reports,
         has_function_privilege(current_user, 'public.ds_enqueue_due_certification_scans(timestamptz)', 'EXECUTE') AS can_enqueue_due_certification_scans,
         has_function_privilege(current_user, 'public.ds_purge_tls_certificate_forensics_v1(timestamptz)', 'EXECUTE') AS can_purge_tls_certificate_forensics,
         (has_table_privilege(current_user, 'public.ds_tls_certificate_forensics', 'SELECT')
           OR has_table_privilege(current_user, 'public.ds_tls_certificate_forensics', 'INSERT')
           OR has_table_privilege(current_user, 'public.ds_tls_certificate_forensics', 'UPDATE')
           OR has_table_privilege(current_user, 'public.ds_tls_certificate_forensics', 'DELETE')) AS can_touch_tls_certificate_forensics_table,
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
        can_purge_tls_certificate_forensics: true,
        can_touch_tls_certificate_forensics_table: false,
        can_execute_worker_functions: false,
        can_read_reports: false,
        can_write_reports: false,
        can_create_objects: false,
      });
    });

    it("lets the real worker role write a TLS-E record and only the real retention role purge it", async () => {
      const hostname = "tls-e-roles.example.org";
      await targetAdminPool!.query(
        "INSERT INTO ds_domains (hostname, enrollment, profile_version) VALUES ($1, 'on_demand', 'public-audit-v1')",
        [hostname],
      );
      const job = await targetAdminPool!.query<{ id: string }>(
        "INSERT INTO ds_public_audit_jobs (hostname, target_url) VALUES ($1, $2) RETURNING id",
        [hostname, `https://${hostname}/`],
      );
      const fingerprint = Array.from({ length: 32 }, () => "AB").join(":");
      const store = new PostgresTlsCertificateForensicsStore(workerPool!);
      for (const ageDays of [91, 1]) {
        await store.save(job.rows[0]!.id, buildTlsCertificateForensicsV1({
          host: hostname,
          observedAt: new Date(Date.now() - ageDays * 24 * 60 * 60 * 1_000).toISOString(),
          authorizationErrorCode: "CERT_HAS_EXPIRED",
          derivedCategory: "expired",
          hostCertificateRelation: "covered",
          leaf: {
            sha256: fingerprint, commonName: null, subjectAltNames: [], issuerCommonName: "Autoridad de prueba",
            issuerOrganization: null, validFrom: null, validTo: null,
          },
          chainSha256: [fingerprint],
          trustStore: "node_default_root_store",
        }));
      }
      await expect(workerPool!.query("SELECT 1 FROM ds_tls_certificate_forensics")).rejects.toMatchObject({ code: "42501" });
      await expect(runTlsCertificateForensicsPurge(workerPool!)).rejects.toMatchObject({ code: "42501" });
      await expect(retentionPool!.query("SELECT 1 FROM ds_tls_certificate_forensics")).rejects.toMatchObject({ code: "42501" });

      await expect(runTlsCertificateForensicsPurge(retentionPool!)).resolves.toBe(1);

      const left = await targetAdminPool!.query("SELECT 1 FROM ds_tls_certificate_forensics WHERE job_id = $1", [job.rows[0]!.id]);
      expect(left.rowCount).toBe(1);
      await expect(workerPool!.query("SELECT ds_fail_scan(gen_random_uuid(), gen_random_uuid(), 'executor_failed', 3, NULL::jsonb)"))
        .rejects.toThrow(/scan_lease_lost/u);
    });

    it("is idempotent and leaves the expected migration state", async () => {
      if (!ADMIN_DATABASE_URL) return;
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
      const retentionUrl = new URL(targetUrl);
      retentionUrl.username = "ds_retention";
      retentionUrl.password = RETENTION_PASSWORD;
      await provisionProductionDevelopmentSecurityDatabase({
        adminUrl: ADMIN_DATABASE_URL,
        apiDatabaseUrl: targetUrl.toString(),
        workerDatabaseUrl: workerUrl.toString(),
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
      const epochAfter = await targetAdminPool?.query<{ advanced_at: Date }>(
        "SELECT advanced_at FROM public.ds_scan_admission_epoch WHERE singleton IS TRUE",
      );
      expect(epochAfter?.rows[0]?.advanced_at.getTime()).toBeGreaterThan(
        epochBefore?.rows[0]?.advanced_at.getTime() ?? 0,
      );
    });
  },
);

// D14: caracterización de los códigos de roles y propietario de producción que
// no tenían prueba. Cada caso arranca con el clúster limpio y borra lo que crea.
type CodedFailure = { code: string; safeCause: string | undefined };

async function failureOf(run: Promise<void>): Promise<CodedFailure> {
  try {
    await run;
  } catch (error: unknown) {
    return error as CodedFailure;
  }
  throw new Error("expected production provisioning to fail");
}

describePostgres.sequential(
  "DS production provisioning failure codes on a clean cluster",
  () => {
    const CHARACTERIZATION_DATABASE = "development_security_test_production_error_codes";
    let characterizationAdminPool: Pool | undefined;

    function characterizationPool(): Pool {
      if (!characterizationAdminPool) {
        throw new Error("DS_TEST_DATABASE_URL_required");
      }
      return characterizationAdminPool;
    }

    function characterizationSettings(): ProductionProvisioningSettings {
      if (!ADMIN_DATABASE_URL) throw new Error("DS_TEST_DATABASE_URL_required");
      const runtimeUrl = (role: string, password: string): string => {
        const url = new URL(ADMIN_DATABASE_URL);
        url.pathname = `/${CHARACTERIZATION_DATABASE}`;
        url.username = role;
        url.password = password;
        return url.toString();
      };
      return {
        adminUrl: ADMIN_DATABASE_URL,
        apiDatabaseUrl: runtimeUrl("ds_api", API_PASSWORD),
        workerDatabaseUrl: runtimeUrl("ds_worker", WORKER_PASSWORD),
        retentionDatabaseUrl: runtimeUrl("ds_retention", RETENTION_PASSWORD),
        databaseName: CHARACTERIZATION_DATABASE,
        migratorPassword: MIGRATOR_PASSWORD,
        tlsCa: TEST_CA,
        bootstrapEnabled: "1",
        testPostgresIsolated: TEST_OPT_IN,
      };
    }

    async function dropCharacterizationObjects(): Promise<void> {
      const pool = characterizationPool();
      await pool.query(`DROP DATABASE IF EXISTS "${CHARACTERIZATION_DATABASE}"`);
      await pool.query("DROP ROLE IF EXISTS ds_retention, ds_worker, ds_api, ds_read, ds_migrator");
    }

    beforeAll(async () => {
      if (!ADMIN_DATABASE_URL) return;
      characterizationAdminPool = new Pool({ connectionString: ADMIN_DATABASE_URL, max: 1 });
      const existing = await characterizationPool().query<{
        database_exists: boolean;
        role_count: number;
      }>(
        `SELECT
         EXISTS(SELECT 1 FROM pg_database WHERE datname = $1) AS database_exists,
         (SELECT count(*)::integer FROM pg_roles WHERE rolname = ANY($2)) AS role_count`,
        [CHARACTERIZATION_DATABASE, ROLE_NAMES],
      );
      if (
        existing.rows[0]?.database_exists ||
        existing.rows[0]?.role_count !== 0
      ) {
        throw new Error("development_security_test_cluster_must_be_clean");
      }
    });

    afterEach(async () => {
      if (!characterizationAdminPool) return;
      await dropCharacterizationObjects();
    });

    afterAll(async () => {
      if (!characterizationAdminPool) return;
      try {
        await dropCharacterizationObjects();
      } finally {
        await characterizationAdminPool.end();
      }
    });

    it("fails with DS_PRODUCTION_MANAGED_ROLE_COLLISION when ds_read exists without the managed comment", async () => {
      await characterizationPool().query("CREATE ROLE ds_read NOLOGIN");

      const failure = await failureOf(
        provisionProductionDevelopmentSecurityDatabase(characterizationSettings()),
      );

      expect(failure.code).toBe("DS_PRODUCTION_MANAGED_ROLE_COLLISION");
      expect(failure.safeCause).toBeUndefined();
    });

    it("fails with DS_PRODUCTION_DATABASE_OWNER_mismatch when the target database is not owned by ds_migrator", async () => {
      await characterizationPool().query(
        `CREATE DATABASE "${CHARACTERIZATION_DATABASE}" OWNER postgres TEMPLATE template0 ENCODING 'UTF8'`,
      );

      const failure = await failureOf(
        provisionProductionDevelopmentSecurityDatabase(characterizationSettings()),
      );

      expect(failure.code).toBe("DS_PRODUCTION_DATABASE_OWNER_mismatch");
      expect(failure.safeCause).toBeUndefined();
    });
  },
);
