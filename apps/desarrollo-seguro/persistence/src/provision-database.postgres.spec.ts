import { randomUUID } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { assessPrivacy } from "@desarrolloseguro/core";
import {
  provisionDevelopmentSecurityDatabase,
  type ProvisioningSettings,
} from "./provision-database.js";
import { PostgresScanStore, type ScanCheck } from "./scan-store.js";
import { DEVELOPMENT_SECURITY_MIGRATION_COUNT } from "./run-migrations.js";
import {
  assertSafePostgresTestTarget,
  isSafePostgresTestTarget,
  POSTGRES_TEST_OPT_IN,
  POSTGRES_TEST_OPT_IN_VALUE,
} from "./postgres-test-safety.js";

const ADMIN_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const POSTGRES_TEST_OPT_IN_VALUE_FROM_ENV = process.env[POSTGRES_TEST_OPT_IN];
const TEST_DATABASE_NAME = "development_security_test_provisioned";
const MIGRATOR_PASSWORD = "development-security-migrator-test-only";
const API_PASSWORD = "desarrollo-seguro-api-test-only";
const WORKER_PASSWORD = "desarrollo-seguro-worker-test-only";
const CONTROLS_V1_IDS = [
  "DS-DNS-01",
  "DS-TLS-01",
  "DS-TLS-02",
  "DS-HTTP-01",
  "DS-HDR-01",
  "DS-PRIV-01",
  "DS-PRIV-02",
  "DS-PRIV-03",
  "DS-QUAL-01",
] as const;
const COMPLETE_REVIEWED_SCOPE = [
  "/",
  "/precios",
  "/informe",
];

const describePostgres = isSafePostgresTestTarget(
  ADMIN_DATABASE_URL,
  POSTGRES_TEST_OPT_IN_VALUE_FROM_ENV,
)
  ? describe
  : describe.skip;

describe("PostgreSQL test target safety guard", () => {
  it("requires explicit opt-in before enabling destructive integration tests", () => {
    expect(() =>
      assertSafePostgresTestTarget(
        "postgres://localhost/development_security_test_admin",
        undefined,
      ),
    ).toThrow("DS_TEST_POSTGRES_ISOLATED_opt_in_required");
  });

  it("rejects a non-loopback database host even with explicit opt-in", () => {
    expect(() =>
      assertSafePostgresTestTarget(
        "postgres://db.example.com/development_security_test_admin",
        POSTGRES_TEST_OPT_IN_VALUE,
      ),
    ).toThrow("DS_TEST_DATABASE_URL_must_use_loopback");
  });

  it("rejects connection-string host overrides even when the URL host is loopback", () => {
    expect(() =>
      assertSafePostgresTestTarget(
        "postgres://localhost/development_security_test_admin?host=db.example.com",
        POSTGRES_TEST_OPT_IN_VALUE,
      ),
    ).toThrow("DS_TEST_DATABASE_URL_overrides_forbidden");
  });

  it("rejects a database name outside the isolated test prefix", () => {
    expect(() =>
      assertSafePostgresTestTarget(
        "postgres://127.0.0.1/legacy",
        POSTGRES_TEST_OPT_IN_VALUE,
      ),
    ).toThrow("DS_TEST_DATABASE_URL_must_target_isolated_database");
  });

  it("accepts a loopback database only with the isolated cluster opt-in", () => {
    expect(
      assertSafePostgresTestTarget(
        "postgres://[::1]/development_security_test_admin",
        POSTGRES_TEST_OPT_IN_VALUE,
      ).hostname,
    ).toBe("[::1]");
  });
});

describePostgres.sequential(
  "Development Security database provisioning",
  () => {
    let adminPool: Pool | undefined;
    let targetAdminPool: Pool | undefined;
    let databaseWasAbsentBeforeTest = false;
    let rolesWereAbsentBeforeTest = false;

    beforeAll(async () => {
      if (!ADMIN_DATABASE_URL) return;
      assertSafePostgresTestTarget(
        ADMIN_DATABASE_URL,
        POSTGRES_TEST_OPT_IN_VALUE_FROM_ENV,
      );
      adminPool = new Pool({ connectionString: ADMIN_DATABASE_URL, max: 1 });
      const existingObjects = await adminPool.query<{
        database_exists: boolean;
        role_count: number;
      }>(
        `SELECT
           EXISTS(SELECT 1 FROM pg_database WHERE datname = $1) AS database_exists,
           (SELECT count(*)::integer FROM pg_roles
             WHERE rolname = ANY($2)) AS role_count`,
        [TEST_DATABASE_NAME, ["ds_read", "ds_migrator", "ds_api", "ds_worker"]],
      );
      if (
        existingObjects.rows[0]?.database_exists ||
        existingObjects.rows[0]?.role_count !== 0
      ) {
        throw new Error("development_security_test_cluster_must_be_clean");
      }
      databaseWasAbsentBeforeTest = true;
      rolesWereAbsentBeforeTest = true;
      const targetUrl = new URL(ADMIN_DATABASE_URL);
      targetUrl.pathname = `/${TEST_DATABASE_NAME}`;
      targetAdminPool = new Pool({
        connectionString: targetUrl.toString(),
        max: 1,
      });
      const settings: ProvisioningSettings = {
        adminUrl: ADMIN_DATABASE_URL,
        databaseName: TEST_DATABASE_NAME,
        migratorPassword: MIGRATOR_PASSWORD,
        apiPassword: API_PASSWORD,
        workerPassword: WORKER_PASSWORD,
        isolatedTestOptIn: POSTGRES_TEST_OPT_IN_VALUE_FROM_ENV,
      };
      await provisionDevelopmentSecurityDatabase(settings);
    });

    afterAll(async () => {
      if (!adminPool) return;
      try {
        await targetAdminPool?.end();
        if (databaseWasAbsentBeforeTest) {
          await adminPool.query(
            `DROP DATABASE IF EXISTS "${TEST_DATABASE_NAME}" WITH (FORCE)`,
          );
        }
        if (rolesWereAbsentBeforeTest) {
          await adminPool.query("REVOKE ds_read FROM ds_api, ds_worker");
          await adminPool.query(
            "DROP ROLE IF EXISTS ds_api, ds_worker, ds_read, ds_migrator",
          );
        }
      } finally {
        await adminPool.end();
      }
    });

    it("creates separate least-privilege runtime roles and an owned database", async () => {
      const result = await targetAdminPool?.query<{
        database_owner: string;
        api_can_select: boolean;
        api_can_mutate_profile_controls: boolean;
        api_can_mutate_profile_check_rules: boolean;
        api_can_select_public_check_columns: boolean;
        api_can_select_raw_evidence: boolean;
        api_can_select_lease_token: boolean;
        api_can_select_failure_code: boolean;
        api_can_select_failure_diagnostic: boolean;
        api_can_issue_badges: boolean;
        api_can_revoke_badges: boolean;
        api_can_select_metrics: boolean;
        api_can_insert_jobs: boolean;
        api_can_insert_domains: boolean;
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
        worker_can_execute_scan_admission: boolean;
        worker_can_execute_on_demand_request: boolean;
        worker_can_execute_target_url_request: boolean;
        public_can_execute_scan_admission: boolean;
        public_can_execute_on_demand_request: boolean;
        api_can_write_reports: boolean;
        worker_can_update_state: boolean;
        worker_can_update_hostname: boolean;
        worker_can_execute_completion: boolean;
        worker_can_update_scan_progress: boolean;
        worker_can_execute_public_policy_completion: boolean;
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
        worker_can_execute_lease_recovery: boolean;
        migrator_can_execute_retention: boolean;
        api_can_execute_retention: boolean;
        worker_can_execute_retention: boolean;
        worker_can_insert_reports: boolean;
        worker_can_delete_reports: boolean;
        worker_can_mutate_profile_controls: boolean;
        worker_can_mutate_profile_check_rules: boolean;
        worker_can_select_public_check_columns: boolean;
        worker_can_select_raw_evidence: boolean;
        worker_can_select_lease_token: boolean;
        worker_is_reader_member: boolean;
        reader_can_select: boolean;
        reader_can_select_raw_evidence: boolean;
        reader_can_select_public_evidence: boolean;
        reader_can_select_public_policy: boolean;
        reader_can_select_scan_progress: boolean;
        reader_can_select_internal_audit_diagnostic: boolean;
        worker_can_execute_internal_audit_completion: boolean;
        worker_can_insert_internal_audit_diagnostic: boolean;
        reader_can_insert: boolean;
      }>(
        `SELECT
         (SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = $1) AS database_owner,
         has_table_privilege('ds_api', 'ds_domains', 'SELECT') AS api_can_select,
         (has_table_privilege('ds_api', 'public.ds_profile_controls', 'INSERT')
           OR has_table_privilege('ds_api', 'public.ds_profile_controls', 'UPDATE')
           OR has_table_privilege('ds_api', 'public.ds_profile_controls', 'DELETE')
           OR has_table_privilege('ds_api', 'public.ds_profile_controls', 'TRUNCATE')) AS api_can_mutate_profile_controls,
         (has_table_privilege('ds_api', 'public.ds_profile_check_rules', 'INSERT')
           OR has_table_privilege('ds_api', 'public.ds_profile_check_rules', 'UPDATE')
           OR has_table_privilege('ds_api', 'public.ds_profile_check_rules', 'DELETE')
           OR has_table_privilege('ds_api', 'public.ds_profile_check_rules', 'TRUNCATE')) AS api_can_mutate_profile_check_rules,
         has_column_privilege('ds_api', 'public.ds_check_results', 'summary', 'SELECT') AS api_can_select_public_check_columns,
         has_column_privilege('ds_api', 'public.ds_check_results', 'evidence_json', 'SELECT') AS api_can_select_raw_evidence,
         has_column_privilege('ds_api', 'public.ds_scan_jobs', 'lease_token', 'SELECT') AS api_can_select_lease_token,
         has_column_privilege('ds_api', 'public.ds_scan_jobs', 'public_error_code', 'SELECT') AS api_can_select_failure_code,
         has_column_privilege('ds_api', 'public.ds_scan_jobs', 'failure_diagnostic', 'SELECT') AS api_can_select_failure_diagnostic,
         has_column_privilege('ds_api', 'public.ds_scan_jobs', 'target_url', 'SELECT') AS api_can_select_target_url,
         has_table_privilege('ds_api', 'public.ds_report_badges', 'INSERT') AS api_can_issue_badges,
         has_column_privilege('ds_api', 'public.ds_report_badges', 'revoked_at', 'UPDATE') AS api_can_revoke_badges,
         has_table_privilege('ds_api', 'public.ds_scan_metrics', 'SELECT') AS api_can_select_metrics,
         has_table_privilege('ds_api', 'ds_scan_jobs', 'INSERT') AS api_can_insert_jobs,
         has_table_privilege('ds_api', 'ds_domains', 'INSERT') AS api_can_insert_domains,
         has_function_privilege('ds_api', 'public.ds_ensure_fresh_scan(text,text,text)', 'EXECUTE') AS api_can_execute_scan_admission,
         has_function_privilege('ds_api', 'public.ds_request_on_demand_scan(text)', 'EXECUTE') AS api_can_execute_on_demand_request,
         has_function_privilege('ds_api', 'public.ds_request_on_demand_target_scan(text,text)', 'EXECUTE') AS api_can_execute_target_url_request,
         has_function_privilege('ds_api', 'public.ds_read_public_audit_report(uuid)', 'EXECUTE') AS api_can_read_public_audit_v2_report,
         has_function_privilege('ds_api', 'public.ds_read_public_audit_report_summary(uuid)', 'EXECUTE') AS api_can_read_public_audit_report_summary,
         has_function_privilege('ds_api', 'public.ds_read_public_audit_v2_history(text,integer)', 'EXECUTE') AS api_can_read_public_audit_v2_history,
         has_function_privilege('ds_api', 'public.ds_enqueue_public_audit(text,text)', 'EXECUTE') AS api_can_admit_public_audit,
         has_function_privilege('ds_api', 'public.ds_read_public_audit_job(text,uuid)', 'EXECUTE') AS api_can_read_public_audit_job,
         NOT has_function_privilege('ds_api', 'public.ds_claim_next_public_audit(integer)', 'EXECUTE') AS api_cannot_claim_public_audit,
         NOT has_function_privilege('ds_api', 'public.ds_update_public_audit_progress(uuid,uuid,jsonb)', 'EXECUTE') AS api_cannot_update_public_audit,
         NOT has_function_privilege('ds_api', 'public.ds_fail_public_audit(uuid,uuid,text)', 'EXECUTE') AS api_cannot_fail_public_audit,
         NOT has_function_privilege('ds_api', 'public.ds_publish_public_audit_report_v2_under_lease(uuid,uuid,jsonb)', 'EXECUTE') AS api_cannot_publish_public_audit,
         has_function_privilege('ds_worker', 'public.ds_ensure_fresh_scan(text,text,text)', 'EXECUTE') AS worker_can_execute_scan_admission,
         has_function_privilege('ds_worker', 'public.ds_request_on_demand_scan(text)', 'EXECUTE') AS worker_can_execute_on_demand_request,
         has_function_privilege('ds_worker', 'public.ds_request_on_demand_target_scan(text,text)', 'EXECUTE') AS worker_can_execute_target_url_request,
         EXISTS (
           SELECT 1 FROM pg_proc AS routine
           CROSS JOIN LATERAL aclexplode(coalesce(routine.proacl, acldefault('f', routine.proowner))) AS privilege
           WHERE routine.oid = 'public.ds_ensure_fresh_scan(text,text,text)'::regprocedure
             AND privilege.grantee = 0 AND privilege.privilege_type = 'EXECUTE'
         ) AS public_can_execute_scan_admission,
         EXISTS (
           SELECT 1 FROM pg_proc AS routine
           CROSS JOIN LATERAL aclexplode(coalesce(routine.proacl, acldefault('f', routine.proowner))) AS privilege
           WHERE routine.oid = 'public.ds_request_on_demand_scan(text)'::regprocedure
             AND privilege.grantee = 0 AND privilege.privilege_type = 'EXECUTE'
         ) AS public_can_execute_on_demand_request,
         has_table_privilege('ds_api', 'ds_scan_runs', 'INSERT') AS api_can_write_reports,
         has_column_privilege('ds_worker', 'ds_scan_jobs', 'state', 'UPDATE') AS worker_can_update_state,
         has_column_privilege('ds_worker', 'ds_scan_jobs', 'hostname', 'UPDATE') AS worker_can_update_hostname,
         has_function_privilege('ds_worker', 'public.ds_complete_scan_with_privacy(uuid,uuid,timestamp with time zone,text,timestamp with time zone,text,jsonb,jsonb,jsonb,jsonb)', 'EXECUTE') AS worker_can_execute_completion,
         has_function_privilege('ds_worker', 'public.ds_update_scan_progress(uuid,uuid,jsonb)', 'EXECUTE') AS worker_can_update_scan_progress,
         has_function_privilege('ds_worker', 'public.ds_complete_scan_with_transparency(uuid,uuid,timestamp with time zone,text,timestamp with time zone,text,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)', 'EXECUTE') AS worker_can_execute_public_policy_completion,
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
         has_function_privilege('ds_worker', 'public.ds_complete_scan(uuid,uuid,timestamp with time zone,text,timestamp with time zone,text,jsonb,jsonb,jsonb)', 'EXECUTE') AS worker_can_execute_legacy_completion,
         has_function_privilege('ds_worker', 'public.ds_recover_expired_scan_leases(integer)', 'EXECUTE') AS worker_can_execute_lease_recovery,
         has_function_privilege('ds_migrator', 'public.ds_purge_expired_reports(timestamp with time zone)', 'EXECUTE') AS migrator_can_execute_retention,
         has_function_privilege('ds_api', 'public.ds_purge_expired_reports(timestamp with time zone)', 'EXECUTE') AS api_can_execute_retention,
         has_function_privilege('ds_worker', 'public.ds_purge_expired_reports(timestamp with time zone)', 'EXECUTE') AS worker_can_execute_retention,
         has_table_privilege('ds_worker', 'ds_scan_runs', 'INSERT') AS worker_can_insert_reports,
         has_table_privilege('ds_worker', 'ds_scan_runs', 'DELETE') AS worker_can_delete_reports,
         (has_table_privilege('ds_worker', 'public.ds_profile_controls', 'INSERT')
           OR has_table_privilege('ds_worker', 'public.ds_profile_controls', 'UPDATE')
           OR has_table_privilege('ds_worker', 'public.ds_profile_controls', 'DELETE')
           OR has_table_privilege('ds_worker', 'public.ds_profile_controls', 'TRUNCATE')) AS worker_can_mutate_profile_controls,
         (has_table_privilege('ds_worker', 'public.ds_profile_check_rules', 'INSERT')
           OR has_table_privilege('ds_worker', 'public.ds_profile_check_rules', 'UPDATE')
           OR has_table_privilege('ds_worker', 'public.ds_profile_check_rules', 'DELETE')
           OR has_table_privilege('ds_worker', 'public.ds_profile_check_rules', 'TRUNCATE')) AS worker_can_mutate_profile_check_rules,
         has_column_privilege('ds_worker', 'public.ds_check_results', 'summary', 'SELECT') AS worker_can_select_public_check_columns,
         has_column_privilege('ds_worker', 'public.ds_check_results', 'evidence_json', 'SELECT') AS worker_can_select_raw_evidence,
         has_column_privilege('ds_worker', 'public.ds_scan_jobs', 'lease_token', 'SELECT') AS worker_can_select_lease_token,
         pg_has_role('ds_worker', 'ds_read', 'MEMBER') AS worker_is_reader_member,
         has_table_privilege('ds_read', 'ds_scan_runs', 'SELECT') AS reader_can_select,
         has_column_privilege('ds_read', 'public.ds_check_results', 'evidence_json', 'SELECT') AS reader_can_select_raw_evidence,
         has_table_privilege('ds_read', 'public.ds_public_check_results', 'SELECT') AS reader_can_select_public_evidence,
         has_column_privilege('ds_read', 'public.ds_scan_privacy_assessments', 'assessment_json', 'SELECT') AS reader_can_select_privacy_assessments,
         has_column_privilege('ds_read', 'public.ds_scan_public_policy_transparency', 'assessment_json', 'SELECT') AS reader_can_select_public_policy,
         has_column_privilege('ds_read', 'public.ds_scan_jobs', 'progress_json', 'SELECT') AS reader_can_select_scan_progress,
         has_column_privilege('ds_read', 'public.ds_scan_internal_audit_diagnostics', 'diagnostic_json', 'SELECT') AS reader_can_select_internal_audit_diagnostic,
         has_function_privilege('ds_worker', 'public.ds_complete_scan_with_provider_catalog(uuid,uuid,timestamp with time zone,text,timestamp with time zone,text,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,text,jsonb,jsonb)', 'EXECUTE') AS worker_can_execute_internal_audit_completion,
         has_table_privilege('ds_worker', 'public.ds_scan_internal_audit_diagnostics', 'INSERT') AS worker_can_insert_internal_audit_diagnostic,
         has_table_privilege('ds_worker', 'public.ds_scan_public_policy_transparency', 'SELECT') AS worker_can_select_public_policy,
         has_table_privilege('ds_worker', 'public.ds_scan_privacy_assessments', 'SELECT') AS worker_can_select_privacy_assessments,
         has_table_privilege('ds_read', 'ds_scan_runs', 'INSERT') AS reader_can_insert`,
        [TEST_DATABASE_NAME],
      );

      expect(result?.rows[0]).toEqual({
        database_owner: "ds_migrator",
        api_can_select: false,
        api_can_mutate_profile_controls: false,
        api_can_mutate_profile_check_rules: false,
        api_can_select_public_check_columns: true,
        api_can_select_raw_evidence: false,
        api_can_select_lease_token: false,
        api_can_select_failure_code: true,
        api_can_select_failure_diagnostic: true,
        api_can_select_target_url: true,
        api_can_issue_badges: true,
        api_can_revoke_badges: true,
        api_can_select_metrics: false,
        api_can_insert_jobs: false,
        api_can_insert_domains: false,
        api_can_execute_scan_admission: true,
        api_can_execute_on_demand_request: true,
        api_can_execute_target_url_request: true,
        api_can_read_public_audit_v2_report: true,
        api_can_read_public_audit_report_summary: true,
        api_can_read_public_audit_v2_history: true,
        api_can_admit_public_audit: true,
        api_can_read_public_audit_job: true,
        api_cannot_claim_public_audit: true,
        api_cannot_update_public_audit: true,
        api_cannot_fail_public_audit: true,
        api_cannot_publish_public_audit: true,
        worker_can_execute_scan_admission: false,
        worker_can_execute_on_demand_request: false,
        worker_can_execute_target_url_request: false,
        public_can_execute_scan_admission: false,
        public_can_execute_on_demand_request: false,
        api_can_write_reports: false,
        worker_can_update_state: false,
        worker_can_update_hostname: false,
        worker_can_execute_completion: true,
        worker_can_update_scan_progress: true,
        worker_can_execute_public_policy_completion: true,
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
        worker_can_execute_legacy_completion: false,
        worker_can_execute_lease_recovery: true,
        migrator_can_execute_retention: true,
        api_can_execute_retention: false,
        worker_can_execute_retention: false,
        worker_can_insert_reports: false,
        worker_can_delete_reports: false,
        worker_can_mutate_profile_controls: false,
        worker_can_mutate_profile_check_rules: false,
        worker_can_select_public_check_columns: false,
        worker_can_select_raw_evidence: false,
        worker_can_select_lease_token: false,
        worker_is_reader_member: false,
        reader_can_select: false,
        reader_can_select_raw_evidence: false,
        reader_can_select_public_evidence: true,
        reader_can_select_privacy_assessments: true,
        reader_can_select_public_policy: true,
        reader_can_select_scan_progress: true,
        reader_can_select_internal_audit_diagnostic: true,
        worker_can_execute_internal_audit_completion: true,
        worker_can_insert_internal_audit_diagnostic: false,
        worker_can_select_public_policy: false,
        worker_can_select_privacy_assessments: false,
        reader_can_insert: false,
      });
    });

    it("marks managed roles and keeps memberships limited to the reader role", async () => {
      const roleComments = await adminPool?.query<{
        rolname: string;
        role_comment: string | null;
      }>(
        `SELECT rolname, shobj_description(oid, 'pg_authid') AS role_comment
         FROM pg_roles WHERE rolname = ANY($1) ORDER BY rolname`,
        [["ds_api", "ds_migrator", "ds_read", "ds_worker"]],
      );
      expect(roleComments?.rows).toEqual(
        ["ds_api", "ds_migrator", "ds_read", "ds_worker"].map((rolname) => ({
          rolname,
          role_comment: "development_security: managed role v1",
        })),
      );

      const memberships = await adminPool?.query<{
        member_role: string;
        granted_role: string;
      }>(
        `SELECT member.rolname AS member_role, granted.rolname AS granted_role
         FROM pg_auth_members AS memberships
         JOIN pg_roles AS member ON member.oid = memberships.member
         JOIN pg_roles AS granted ON granted.oid = memberships.roleid
         WHERE member.rolname = ANY($1)
         ORDER BY member.rolname, granted.rolname`,
        [["ds_api", "ds_migrator", "ds_read", "ds_worker"]],
      );
      expect(memberships?.rows).toEqual([
        { member_role: "ds_api", granted_role: "ds_read" },
      ]);
    });

    it("runs public snapshot and report reads with only the API column grants", async () => {
      const job = await createRunningJob(
        "api-read-grants",
        false,
        "controls-v1",
      );
      const checks = CONTROLS_V1_IDS.map((controlId) =>
        makeCheck(controlId, "unknown"),
      );
      const client = await targetAdminPool!.connect();
      try {
        const report = await callCompleteScan(
          client,
          job,
          "inconclusive",
          checks,
        );
        await client.query("SET ROLE ds_api");
        const store = new PostgresScanStore({
          query: client.query.bind(client),
        } as unknown as Pool);
        const snapshot = await store.readPublicDomainSnapshot(job.hostname);
        const publicReport = await store.readPublicReport(report.id);
        expect(snapshot?.lastReport?.id).toBe(report.id);
        expect(publicReport?.id).toBe(report.id);
        expect(publicReport?.checks).toHaveLength(CONTROLS_V1_IDS.length);
      } finally {
        await client.query("RESET ROLE");
        client.release();
      }
    });

    it("can be rerun without duplicating schema or changing role boundaries", async () => {
      if (!ADMIN_DATABASE_URL) return;
      await targetAdminPool?.query(
        `ALTER DEFAULT PRIVILEGES FOR ROLE ds_migrator IN SCHEMA public
         GRANT SELECT ON TABLES TO ds_read`,
      );
      await provisionDevelopmentSecurityDatabase({
        adminUrl: ADMIN_DATABASE_URL,
        databaseName: TEST_DATABASE_NAME,
        migratorPassword: MIGRATOR_PASSWORD,
        apiPassword: API_PASSWORD,
        workerPassword: WORKER_PASSWORD,
        isolatedTestOptIn: POSTGRES_TEST_OPT_IN_VALUE_FROM_ENV,
      });
      const result = await targetAdminPool?.query(
        "SELECT count(*)::integer AS migration_count FROM public.ds_schema_migrations",
      );
      expect(result?.rows[0].migration_count).toBe(DEVELOPMENT_SECURITY_MIGRATION_COUNT);

      const client = await targetAdminPool!.connect();
      try {
        await client.query("SET ROLE ds_migrator");
        await client.query(
          "CREATE TABLE public.ds_future_grant_probe (id integer)",
        );
        await client.query("RESET ROLE");
        const futureTableGrant = await client.query<{ can_select: boolean }>(
          `SELECT has_column_privilege(
            'ds_read', 'public.ds_future_grant_probe', 'id', 'SELECT'
          ) AS can_select`,
        );
        expect(futureTableGrant.rows[0]?.can_select).toBe(false);
        await client.query("DROP TABLE public.ds_future_grant_probe");
      } finally {
        await client.query("RESET ROLE");
        client.release();
      }
    });

    it("lets the worker complete through the function but not insert reports directly", async () => {
      const job = await createRunningJob("permission", false, "controls-v1");
      const client = await targetAdminPool!.connect();
      try {
        await client.query("SET ROLE ds_worker");
        const privileges = await client.query<{
          can_execute: boolean;
          can_insert: boolean;
        }>(
          `SELECT
             has_function_privilege(current_user, 'public.ds_complete_scan_with_privacy(uuid,uuid,timestamptz,text,timestamptz,text,jsonb,jsonb,jsonb,jsonb)', 'EXECUTE') AS can_execute,
             has_function_privilege(current_user, 'public.ds_complete_scan(uuid,uuid,timestamptz,text,timestamptz,text,jsonb,jsonb,jsonb)', 'EXECUTE') AS can_execute_legacy,
             has_table_privilege(current_user, 'public.ds_scan_runs', 'INSERT') AS can_insert`,
        );
        expect(privileges.rows[0]).toEqual({
          can_execute: true,
          can_execute_legacy: false,
          can_insert: false,
        });
        await expect(client.query("SELECT 1")).resolves.toMatchObject({
          rows: [{ "?column?": 1 }],
        });
        await expect(
          client.query("INSERT INTO ds_scan_runs DEFAULT VALUES"),
        ).rejects.toThrow(/permission denied/u);

        const report = await callCompleteScan(client, job, "inconclusive");
        await client.query("RESET ROLE");
        const persisted = await client.query(
          `SELECT runs.hostname, runs.profile_version, runs.trigger,
                  jobs.hostname AS job_hostname,
                  jobs.profile_version AS job_profile_version,
                  jobs.trigger AS job_trigger
           FROM ds_scan_runs AS runs
           JOIN ds_scan_jobs AS jobs ON jobs.id = runs.job_id
           WHERE runs.id = $1`,
          [report.id],
        );
        expect(persisted.rows[0]).toEqual({
          hostname: job.hostname,
          profile_version: job.profileVersion,
          trigger: "scheduled",
          job_hostname: job.hostname,
          job_profile_version: job.profileVersion,
          job_trigger: "scheduled",
        });
      } finally {
        await client.query("RESET ROLE");
        client.release();
      }
    });

    it("rejects a pass based on one required but unregistered control", async () => {
      const job = await createRunningJob("arbitrary", false, "controls-v1");
      const client = await targetAdminPool!.connect();
      try {
        await client.query("SET ROLE ds_worker");
        await expect(
          callCompleteScan(client, job, "pass", [makeCheck("DS-ARBITRARY-99")]),
        ).rejects.toThrow("scan_profile_controls_incomplete");
      } finally {
        await client.query("RESET ROLE");
        client.release();
      }
    });

    it("rejects a pass when controls-v1 coverage is incomplete", async () => {
      const job = await createRunningJob("partial", false, "controls-v1");
      const client = await targetAdminPool!.connect();
      try {
        await client.query("SET ROLE ds_worker");
        await expect(
          callCompleteScan(client, job, "pass", [
            makeCheck(CONTROLS_V1_IDS[0]),
          ]),
        ).rejects.toThrow("scan_profile_controls_incomplete");
      } finally {
        await client.query("RESET ROLE");
        client.release();
      }
    });

    it("accepts pass only when every required controls-v1 control passes", async () => {
      const controls = await targetAdminPool!.query<{
        control_id: string;
        required: boolean;
      }>(
        `SELECT control_id, required FROM ds_profile_controls
         WHERE profile_version = 'controls-v1' ORDER BY control_id`,
      );
      expect(controls.rows.map((control) => control.control_id).sort()).toEqual(
        [...CONTROLS_V1_IDS].sort(),
      );
      const job = await createRunningJob("complete", false, "controls-v1");
      const client = await targetAdminPool!.connect();
      try {
        await client.query("SET ROLE ds_worker");
        const checks: ScanCheck[] = controls.rows.map((control) => ({
          ...makeCheck(control.control_id),
          required: control.required,
        }));
        const report = await callCompleteScan(client, job, "pass", checks);
        await client.query("RESET ROLE");
        const storedControls = await client.query<{ control_id: string }>(
          "SELECT control_id FROM ds_check_results WHERE run_id = $1 ORDER BY control_id",
          [report.id],
        );
        expect(storedControls.rows.map((check) => check.control_id)).toEqual(
          [...CONTROLS_V1_IDS].sort(),
        );
      } finally {
        await client.query("RESET ROLE");
        client.release();
      }
    });

    it("enforces complete controls-v2 route coverage for every verdict", async () => {
      const job = await createRunningJob(
        "v2-coverage",
        false,
        "controls-v2",
        "example.com",
      );
      const missingPassCheck = makeControlsV2Checks(
        "pass",
        COMPLETE_REVIEWED_SCOPE,
      ).filter(
        (check) =>
          !(
            check.controlId === "DS-HTTP-01" &&
            check.targetPath === "/precios" &&
            check.method === "GET"
          ),
      );
      const missingInconclusiveCheck = makeControlsV2Checks(
        "unknown",
        COMPLETE_REVIEWED_SCOPE,
      ).filter(
        (check) =>
          !(
            check.controlId === "DS-QUAL-01" &&
            check.targetPath === "/informe"
          ),
      );
      const client = await targetAdminPool!.connect();
      try {
        await client.query("SET ROLE ds_worker");
        await expect(
          callCompleteScan(
            client,
            job,
            "pass",
            missingPassCheck,
            COMPLETE_REVIEWED_SCOPE,
          ),
        ).rejects.toThrow("scan_check_coverage_incomplete");
        await expect(
          callCompleteScan(
            client,
            job,
            "inconclusive",
            missingInconclusiveCheck,
            COMPLETE_REVIEWED_SCOPE,
          ),
        ).rejects.toThrow("scan_check_coverage_incomplete");
        const completeChecks = makeControlsV2Checks(
          "pass",
          COMPLETE_REVIEWED_SCOPE,
        );
        const report = await callCompleteScan(
          client,
          job,
          "pass",
          completeChecks,
          COMPLETE_REVIEWED_SCOPE,
        );
        await client.query("RESET ROLE");
        const storedCheckCount = await client.query<{ count: string }>(
          "SELECT count(*)::text AS count FROM ds_check_results WHERE run_id = $1",
          [report.id],
        );
        expect(storedCheckCount.rows[0]?.count).toBe("24");
      } finally {
        await client.query("RESET ROLE");
        client.release();
      }
    });

    it("requires HTTPS evidence before controls-v3 can pass the header control", async () => {
      const job = await createRunningJob(
        "v3-https-headers",
        false,
        "controls-v3",
        "example.com",
      );
      const invalidJob = await createRunningJob(
        "v3-http-headers",
        false,
        "controls-v3",
        "http.example.com",
      );
      const incompleteJob = await createRunningJob(
        "v3-missing-scheme-headers",
        false,
        "controls-v3",
        "missing-scheme.example.com",
      );
      const client = await targetAdminPool!.connect();
      try {
        await client.query("SET ROLE ds_worker");
        const checks = makeControlsV3Checks("pass", ["/"]);
        const report = await callCompleteScan(client, job, "pass", checks, [
          "/",
        ]);
        await client.query("RESET ROLE");
        const headerCheck = await client.query<{
          status: string;
          evidence_json: Record<string, unknown>;
        }>(
          `SELECT status, evidence_json
             FROM ds_check_results
            WHERE run_id = $1 AND control_id = 'DS-HDR-01'`,
          [report.id],
        );
        expect(headerCheck.rows[0]).toEqual({
          status: "pass",
          evidence_json: expect.objectContaining({ finalScheme: "https" }),
        });

        const insecureChecks = makeControlsV3Checks("pass", ["/"]).map(
          (check) =>
            check.controlId === "DS-HDR-01"
              ? {
                  ...check,
                  evidence: { ...check.evidence, finalScheme: "http" },
                }
              : check,
        );
        await expect(
          callCompleteScan(client, invalidJob, "pass", insecureChecks, ["/"]),
        ).rejects.toThrow("scan_headers_require_https");

        const missingSchemeChecks = makeControlsV3Checks("pass", ["/"]).map(
          (check) => {
            if (check.controlId !== "DS-HDR-01") return check;
            const evidence = Object.fromEntries(
              Object.entries(check.evidence).filter(
                ([key]) => key !== "finalScheme",
              ),
            );
            return { ...check, evidence };
          },
        );
        await expect(
          callCompleteScan(client, incompleteJob, "pass", missingSchemeChecks, [
            "/",
          ]),
        ).rejects.toThrow("scan_headers_require_https");
      } finally {
        await client.query("RESET ROLE");
        client.release();
      }
    });

    it.each([
      { scope: ["/"], expectedCount: 10 },
      { scope: ["/", "/precios"], expectedCount: 17 },
      { scope: COMPLETE_REVIEWED_SCOPE, expectedCount: 24 },
    ])(
      "enforces controls-v3 coverage of $expectedCount checks in PostgreSQL",
      async ({ scope, expectedCount }) => {
        const job = await createRunningJob(
          `v3-coverage-${expectedCount}`,
          false,
          "controls-v3",
          "example.com",
        );
        const client = await targetAdminPool!.connect();
        try {
          await client.query("SET ROLE ds_worker");
          const report = await callCompleteScan(
            client,
            job,
            "inconclusive",
            makeControlsV3Checks("unknown", scope),
            scope,
          );
          await client.query("RESET ROLE");
          const storedCheckCount = await client.query<{ count: string }>(
            "SELECT count(*)::text AS count FROM ds_check_results WHERE run_id = $1",
            [report.id],
          );
          expect(storedCheckCount.rows[0]?.count).toBe(String(expectedCount));
        } finally {
          await client.query("RESET ROLE");
          client.release();
        }
      },
    );

    it("does not accept controls-v3 HTTPS evidence for controls-v2", async () => {
      const job = await createRunningJob(
        "v2-final-scheme-not-allowlisted",
        false,
        "controls-v2",
      );
      const checks = makeControlsV2Checks("pass", ["/"]).map((check) =>
        check.controlId === "DS-HDR-01"
          ? {
              ...check,
              evidence: {
                ...check.evidence,
                finalScheme: "https",
              },
            }
          : check,
      );
      const client = await targetAdminPool!.connect();
      try {
        await client.query("SET ROLE ds_worker");
        await expect(
          callCompleteScan(client, job, "pass", checks, ["/"]),
        ).rejects.toThrow("scan_evidence_not_allowlisted");
      } finally {
        await client.query("RESET ROLE");
        client.release();
      }
    });

    it.each([
      { scope: ["/"], expectedCount: 10 },
      { scope: ["/", "/precios"], expectedCount: 17 },
      { scope: COMPLETE_REVIEWED_SCOPE, expectedCount: 24 },
    ])(
      "accepts exactly $expectedCount controls-v2 rows for the declared scope",
      async ({ scope, expectedCount }) => {
        const job = await createRunningJob(
          `v2-count-${expectedCount}`,
          false,
          "controls-v2",
          scope.length === 1 ? undefined : "example.com",
        );
        const checks = makeControlsV2Checks("unknown", scope);
        const client = await targetAdminPool!.connect();
        try {
          await client.query("SET ROLE ds_worker");
          const report = await callCompleteScan(
            client,
            job,
            "inconclusive",
            checks,
            scope,
          );
          await client.query("RESET ROLE");
          const storedCheckCount = await client.query<{ count: string }>(
            "SELECT count(*)::text AS count FROM ds_check_results WHERE run_id = $1",
            [report.id],
          );
          expect(storedCheckCount.rows[0]?.count).toBe(String(expectedCount));
        } finally {
          await client.query("RESET ROLE");
          client.release();
        }
      },
    );

    it("rejects missing host-level controls-v2 checks on an inconclusive report", async () => {
      const job = await createRunningJob(
        "v2-host-coverage",
        false,
        "controls-v2",
      );
      const incompleteChecks = makeControlsV2Checks("unknown").filter(
        (check) => check.controlId !== "DS-TLS-02",
      );
      const client = await targetAdminPool!.connect();
      try {
        await client.query("SET ROLE ds_worker");
        await expect(
          callCompleteScan(client, job, "inconclusive", incompleteChecks),
        ).rejects.toThrow("scan_check_coverage_incomplete");
      } finally {
        await client.query("RESET ROLE");
        client.release();
      }
    });

    it.each([405, 501])(
      "stores unsupported HTTPS HEAD status %s as unknown with complete v2 coverage",
      async (statusCode) => {
        const job = await createRunningJob(
          `v2-head-unsupported-${statusCode}`,
          false,
          "controls-v2",
        );
        const checks = makeControlsV2Checks("unknown").map((check) => {
          if (check.controlId !== "DS-HTTP-01" || check.method !== "HEAD") {
            return check;
          }
          return {
            ...check,
            evidence: {
              statusCode,
              redirectedToHttps: true,
              finalScheme: "https",
            },
          };
        });
        const client = await targetAdminPool!.connect();
        try {
          await client.query("SET ROLE ds_worker");
          const report = await callCompleteScan(
            client,
            job,
            "inconclusive",
            checks,
          );
          await client.query("RESET ROLE");
          const storedHead = await client.query<{ status: string }>(
            `SELECT status FROM ds_check_results
           WHERE run_id = $1 AND control_id = 'DS-HTTP-01' AND method = 'HEAD'`,
            [report.id],
          );
          expect(storedHead.rows[0]?.status).toBe("unknown");
        } finally {
          await client.query("RESET ROLE");
          client.release();
        }
      },
    );

    it("rejects completion when the worker lease has expired", async () => {
      const job = await createRunningJob("expired", true);
      const client = await targetAdminPool!.connect();
      try {
        await client.query("SET ROLE ds_worker");
        await expect(
          callCompleteScan(client, job, "inconclusive"),
        ).rejects.toThrow("scan_lease_lost");
      } finally {
        await client.query("RESET ROLE");
        client.release();
      }
    });

    it("rejects a verdict inconsistent with required checks", async () => {
      const job = await createRunningJob("verdict");
      const client = await targetAdminPool!.connect();
      try {
        await client.query("SET ROLE ds_worker");
        await expect(callCompleteScan(client, job, "pass")).rejects.toThrow(
          "scan_verdict_does_not_match_checks",
        );
      } finally {
        await client.query("RESET ROLE");
        client.release();
      }
    });

    async function createRunningJob(
      suffix: string,
      expired = false,
      profileVersion = "controls-v1",
      hostnameOverride?: string,
    ): Promise<{
      id: string;
      leaseToken: string;
      hostname: string;
      profileVersion: string;
    }> {
      const hostname =
        hostnameOverride ?? `function-${suffix}-${randomUUID()}.example.net`;
      await targetAdminPool!.query(
        `INSERT INTO ds_domains(hostname, enrollment, profile_version)
         VALUES($1, 'on_demand', $2)
         ON CONFLICT(hostname) DO NOTHING`,
        [hostname, profileVersion],
      );
      const result = await targetAdminPool!.query<{
        id: string;
        lease_token: string;
      }>(
        `INSERT INTO ds_scan_jobs(
           hostname, profile_version, trigger, state, queued_at, available_at,
           lease_until, lease_token, attempts
         ) VALUES($1, $2, 'scheduled', 'running', clock_timestamp(), clock_timestamp(),
           CASE WHEN $3 THEN clock_timestamp() - interval '1 second'
                ELSE clock_timestamp() + interval '1 minute' END,
           gen_random_uuid(), 1)
         RETURNING id, lease_token`,
        [hostname, profileVersion, expired],
      );
      return {
        id: result.rows[0].id,
        leaseToken: result.rows[0].lease_token,
        hostname,
        profileVersion,
      };
    }

    async function callCompleteScan(
      client: PoolClient,
      job: { id: string; leaseToken: string; profileVersion?: string },
      verdict: "pass" | "inconclusive",
      checks: readonly ScanCheck[] = [makeCheck("DS-HTTP-01", "unknown")],
      scope: readonly string[] = ["/"],
    ): Promise<{ id: string }> {
      const completedAt = new Date();
      const startedAt = new Date(completedAt.getTime() - 1000);
      const result = await client.query<{ id: string }>(
        `SELECT public.ds_complete_scan_with_privacy(
           $1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10::jsonb
         ) AS id`,
        [
          job.id,
          job.leaseToken,
          completedAt,
          "scanner-test-version",
          startedAt,
          verdict,
          JSON.stringify(scope),
          JSON.stringify(
            checks.map((check) => ({
              ...check,
              limitation: `Resultado limitado a las rutas públicas declaradas del perfil ${job.profileVersion ?? "controls-v1"}.`,
              observedAt: completedAt,
            })),
          ),
          JSON.stringify({
            requestsCount: 1,
            bytesCount: 0,
            durationMs: 1,
            pagesCount: scope.length,
          }),
          JSON.stringify(assessPrivacy({ criteria: [] })),
        ],
      );
      return { id: result.rows[0].id };
    }

    function makeCheck(
      controlId: string,
      status: "pass" | "unknown" = "pass",
      targetPath = "/",
      method?: string,
      profileVersion = "controls-v1",
    ) {
      const methodByControl: Record<string, string> = {
        "DS-DNS-01": "DNS",
        "DS-TLS-01": "TLS",
        "DS-TLS-02": "TLS",
        "DS-HTTP-01": "HEAD",
        "DS-HDR-01": "GET",
        "DS-PRIV-01": "GET",
        "DS-PRIV-02": "GET",
        "DS-PRIV-03": "GET",
        "DS-QUAL-01": "GET",
      };
      return {
        controlId,
        status,
        required: true,
        severity: "high",
        observedAt: new Date(),
        targetPath,
        method: method ?? methodByControl[controlId] ?? "GET",
        summary:
          controlId === "DS-TLS-02" && status === "unknown"
            ? "No se pudieron determinar todas las versiones de TLS; faltan resultados de una o más pruebas."
            : `Comprobación ${controlId}: ${status}.`,
        limitation: `Resultado limitado a las rutas públicas declaradas del perfil ${profileVersion}.`,
        evidence: status === "pass" ? passingEvidence(controlId) : {},
      };
    }

    function makeControlsV2Checks(
      status: "pass" | "unknown",
      scope: readonly string[] = ["/"],
    ): ScanCheck[] {
      const hostChecks = [
        ["DS-DNS-01", "DNS"],
        ["DS-TLS-01", "TLS"],
        ["DS-TLS-02", "TLS"],
      ] as const;
      const routeChecks = [
        ["DS-HTTP-01", "HEAD"],
        ["DS-HTTP-01", "GET"],
        ["DS-HDR-01", "GET"],
        ["DS-PRIV-01", "GET"],
        ["DS-PRIV-02", "GET"],
        ["DS-PRIV-03", "GET"],
        ["DS-QUAL-01", "GET"],
      ] as const;
      return [
        ...hostChecks.map(([controlId, method]) =>
          makeCheck(controlId, status, "/", method, "controls-v2"),
        ),
        ...scope.flatMap((targetPath) =>
          routeChecks.map(([controlId, method]) =>
            makeCheck(controlId, status, targetPath, method, "controls-v2"),
          ),
        ),
      ];
    }

    function makeControlsV3Checks(
      status: "pass" | "unknown",
      scope: readonly string[] = ["/"],
    ): ScanCheck[] {
      return makeControlsV2Checks(status, scope).map((check) => {
        if (check.controlId !== "DS-HDR-01") return check;
        return {
          ...check,
          limitation:
            "Resultado limitado a las rutas públicas declaradas del perfil controls-v3.",
          evidence: { ...check.evidence, finalScheme: "https" },
        };
      });
    }

    function passingEvidence(controlId: string): Record<string, unknown> {
      const evidenceByControl: Record<string, Record<string, unknown>> = {
        "DS-DNS-01": {
          addressClass: "public",
          aRecordCount: 1,
          aaaaRecordCount: 0,
        },
        "DS-TLS-01": {
          protocol: "TLSv1.3",
          certificateValid: true,
          hostnameMatches: true,
        },
        "DS-TLS-02": {
          tls10Accepted: false,
          tls11Accepted: false,
          tls12Accepted: true,
          tls13Accepted: true,
        },
        "DS-HTTP-01": {
          statusCode: 200,
          redirectedToHttps: true,
          finalScheme: "https",
        },
        "DS-HDR-01": {
          hsts: true,
          nosniff: true,
          frameProtection: true,
          referrerPolicy: true,
          csp: true,
        },
        "DS-PRIV-01": { thirdPartyAttempts: 0, blockedRequests: 0 },
        "DS-PRIV-02": {
          cookieCount: 0,
          insecureCookieCount: 0,
          thirdPartyCookieCount: 0,
          inspected: true,
        },
        "DS-PRIV-03": { mixedContentCount: 0, insecureNavigationCount: 0 },
        "DS-QUAL-01": {
          documentStatusCode: 200,
          failedEssentialResourceCount: 0,
        },
      };
      const evidence = evidenceByControl[controlId];
      return evidence ?? {};
    }
  },
);

// D14: caracterización de los códigos de roles y propietario de desarrollo que
// no tenían prueba. Cada caso arranca con el clúster limpio y borra lo que crea.
type CodedFailure = { code: string; safeCause: string | undefined };

async function failureOf(run: Promise<void>): Promise<CodedFailure> {
  try {
    await run;
  } catch (error: unknown) {
    return error as CodedFailure;
  }
  throw new Error("expected development provisioning to fail");
}

describePostgres.sequential(
  "Development Security provisioning failure codes on a clean cluster",
  () => {
    const CHARACTERIZATION_DATABASE = "development_security_test_dev_error_codes";
    let characterizationAdminPool: Pool | undefined;

    function characterizationPool(): Pool {
      if (!characterizationAdminPool) {
        throw new Error("DS_TEST_DATABASE_URL_required");
      }
      return characterizationAdminPool;
    }

    function characterizationSettings(): ProvisioningSettings {
      if (!ADMIN_DATABASE_URL) throw new Error("DS_TEST_DATABASE_URL_required");
      return {
        adminUrl: ADMIN_DATABASE_URL,
        databaseName: CHARACTERIZATION_DATABASE,
        migratorPassword: MIGRATOR_PASSWORD,
        apiPassword: API_PASSWORD,
        workerPassword: WORKER_PASSWORD,
        isolatedTestOptIn: POSTGRES_TEST_OPT_IN_VALUE_FROM_ENV,
      };
    }

    async function dropCharacterizationObjects(): Promise<void> {
      const pool = characterizationPool();
      await pool.query(`DROP DATABASE IF EXISTS "${CHARACTERIZATION_DATABASE}"`);
      await pool.query("DROP ROLE IF EXISTS ds_worker, ds_api, ds_read, ds_migrator");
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
           (SELECT count(*)::integer FROM pg_roles
             WHERE rolname = ANY($2)) AS role_count`,
        [CHARACTERIZATION_DATABASE, ["ds_read", "ds_migrator", "ds_api", "ds_worker"]],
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

    it("fails with development_security_role_name_collision when ds_read exists without the managed comment", async () => {
      await characterizationPool().query("CREATE ROLE ds_read NOLOGIN");

      const failure = await failureOf(
        provisionDevelopmentSecurityDatabase(characterizationSettings()),
      );

      expect(failure.code).toBe("development_security_role_name_collision");
      expect(failure.safeCause).toBeUndefined();
    });

    it("fails with development_security_database_owner_mismatch when the target database is not owned by ds_migrator", async () => {
      await characterizationPool().query(
        `CREATE DATABASE "${CHARACTERIZATION_DATABASE}" OWNER postgres TEMPLATE template0 ENCODING 'UTF8'`,
      );

      const failure = await failureOf(
        provisionDevelopmentSecurityDatabase(characterizationSettings()),
      );

      expect(failure.code).toBe("development_security_database_owner_mismatch");
      expect(failure.safeCause).toBeUndefined();
    });
  },
);
