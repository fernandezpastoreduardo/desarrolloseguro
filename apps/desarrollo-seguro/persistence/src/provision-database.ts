import { Pool } from "pg";
import { pathToFileURL } from "node:url";
import { runDevelopmentSecurityMigrations } from "./run-migrations.js";
import {
  assertSafePostgresTestTarget,
  PostgresTestTargetError,
  postgresTestDatabaseName,
  SAFE_POSTGRES_TEST_DATABASE_PREFIX,
} from "./postgres-test-safety.js";
import {
  isSafeDatabaseName,
  quoteIdentifier,
  quoteLiteral,
} from "./provisioning-sql-helpers.js";

const DEFAULT_DATABASE_NAME = `${SAFE_POSTGRES_TEST_DATABASE_PREFIX}local`;
const MANAGED_ROLE_COMMENT = "development_security: managed role v1";
const REQUIRED_SETTINGS = [
  "DS_PROVISION_ADMIN_URL",
  "DS_MIGRATOR_PASSWORD",
  "DS_API_PASSWORD",
  "DS_WORKER_PASSWORD",
] as const;
const INVALID_SETTINGS = "DS_PROVISION_SETTINGS_INVALID";
const UNSAFE_DATABASE_NAME =
  "DS_PROVISION_DATABASE_NAME_must_target_isolated_test_database";

export type ProvisioningSettings = {
  adminUrl: string;
  databaseName: string;
  migratorPassword: string;
  apiPassword: string;
  workerPassword: string;
  isolatedTestOptIn: string | undefined;
};

const PROVISIONING_FAILED = "development_security_database_provisioning_failed";
const CATALOG_CODE_PATTERN = /^(DS_[A-Za-z0-9_]+|development_security_[a-z0-9_]+)$/u;
const SQLSTATE_PATTERN = /^[0-9A-Z]{5}$/u;
const SYSTEM_CODE_PATTERN = /^E[A-Z0-9_]{2,30}$/u;

// Error del aprovisionamiento: `code` pertenece al catálogo y `safeCause` es un
// SQLSTATE o un código de sistema. Nunca contiene la URI, el usuario, la
// contraseña ni el mensaje crudo de la librería.
export class DevelopmentProvisioningError extends Error {
  constructor(
    readonly code: string,
    readonly safeCause: string | undefined,
  ) {
    super(code);
    this.name = "DevelopmentProvisioningError";
  }
}

export function toProvisioningError(
  error: unknown,
): DevelopmentProvisioningError {
  if (error instanceof DevelopmentProvisioningError) return error;
  if (error instanceof PostgresTestTargetError) {
    return new DevelopmentProvisioningError(error.code, undefined);
  }
  const rawCode =
    typeof error === "object" && error !== null && "code" in error
      ? error.code
      : undefined;
  const safeCause =
    typeof rawCode === "string" &&
    (SQLSTATE_PATTERN.test(rawCode) || SYSTEM_CODE_PATTERN.test(rawCode))
      ? rawCode
      : undefined;
  const code =
    error instanceof Error && CATALOG_CODE_PATTERN.test(error.message)
      ? error.message
      : PROVISIONING_FAILED;
  return new DevelopmentProvisioningError(code, safeCause);
}

export function describeProvisioningFailure(error: unknown): string {
  const failure = toProvisioningError(error);
  return failure.safeCause === undefined
    ? failure.code
    : `${failure.code} cause=${failure.safeCause}`;
}

async function main(): Promise<void> {
  const settings = readSettings(process.env);
  await provisionDevelopmentSecurityDatabase(settings);
  process.stdout.write("development_security_database_ready\n");
}

export async function provisionDevelopmentSecurityDatabase(
  rawSettings: unknown,
): Promise<void> {
  try {
    await runProvisioningSteps(rawSettings);
  } catch (error) {
    throw toProvisioningError(error);
  }
}

async function runProvisioningSteps(rawSettings: unknown): Promise<void> {
  const settings = assertSafeProvisioningTarget(rawSettings);
  const adminPool = new Pool({ connectionString: settings.adminUrl, max: 1 });
  try {
    await assertExpectedReadRoleMembers(adminPool);
    await ensureRole(adminPool, "ds_read", null);
    await ensureRole(adminPool, "ds_migrator", settings.migratorPassword);
    await ensureRole(adminPool, "ds_api", settings.apiPassword);
    await ensureRole(adminPool, "ds_worker", settings.workerPassword);
    await ensureDatabase(adminPool, settings.databaseName);
    await adminPool.query(
      `GRANT CONNECT ON DATABASE ${quoteIdentifier(settings.databaseName)}
       TO ds_read, ds_api, ds_worker, ds_migrator`,
    );
    await adminPool.query(
      `REVOKE ALL ON DATABASE ${quoteIdentifier(settings.databaseName)} FROM PUBLIC`,
    );
    await adminPool.query("REVOKE ds_read FROM ds_worker");
    await adminPool.query("GRANT ds_read TO ds_api");
  } finally {
    await adminPool.end();
  }

  const migratorPool = new Pool({
    connectionString: buildConnectionUrl(
      settings.adminUrl,
      settings.databaseName,
      "ds_migrator",
      settings.migratorPassword,
    ),
    max: 1,
  });
  try {
    await migratorPool.query(
      "REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE, CREATE ON SCHEMA public TO ds_migrator",
    );
    await runDevelopmentSecurityMigrations(migratorPool);
    await applyRuntimeGrants(migratorPool);
  } finally {
    await migratorPool.end();
  }
}

export function assertSafeProvisioningTarget(
  value: unknown,
): ProvisioningSettings {
  if (!isRecord(value)) throw new Error(INVALID_SETTINGS);
  const {
    adminUrl,
    databaseName,
    migratorPassword,
    apiPassword,
    workerPassword,
  } = value;
  if (
    !isNonEmptyString(adminUrl) ||
    !isNonEmptyString(databaseName) ||
    !isNonEmptyString(migratorPassword) ||
    !isNonEmptyString(apiPassword) ||
    !isNonEmptyString(workerPassword) ||
    (value.isolatedTestOptIn !== undefined &&
      typeof value.isolatedTestOptIn !== "string")
  ) {
    throw new Error(INVALID_SETTINGS);
  }
  if (!isSafeDatabaseName(databaseName)) {
    throw new Error("development_security_database_name_invalid");
  }
  if (!databaseName.startsWith(SAFE_POSTGRES_TEST_DATABASE_PREFIX)) {
    throw new Error(UNSAFE_DATABASE_NAME);
  }
  const parsedAdminUrl = assertSafePostgresTestTarget(
    adminUrl,
    value.isolatedTestOptIn,
  );
  const adminDatabaseName = postgresTestDatabaseName(parsedAdminUrl);
  if (
    !isSafeDatabaseName(adminDatabaseName) ||
    !adminDatabaseName.startsWith(SAFE_POSTGRES_TEST_DATABASE_PREFIX) ||
    parsedAdminUrl.pathname !== `/${adminDatabaseName}`
  ) {
    throw new Error("development_security_admin_database_name_invalid");
  }
  return {
    adminUrl,
    databaseName,
    migratorPassword,
    apiPassword,
    workerPassword,
    isolatedTestOptIn: value.isolatedTestOptIn,
  };
}

function readSettings(environment: NodeJS.ProcessEnv): ProvisioningSettings {
  for (const name of REQUIRED_SETTINGS) {
    if (!environment[name])
      throw new Error("development_security_settings_missing");
  }

  const databaseName = environment.DS_DATABASE_NAME ?? DEFAULT_DATABASE_NAME;
  return assertSafeProvisioningTarget({
    adminUrl: environment.DS_PROVISION_ADMIN_URL,
    databaseName,
    migratorPassword: environment.DS_MIGRATOR_PASSWORD,
    apiPassword: environment.DS_API_PASSWORD,
    workerPassword: environment.DS_WORKER_PASSWORD,
    isolatedTestOptIn: environment.DS_TEST_POSTGRES_ISOLATED,
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

async function ensureRole(
  pool: Pool,
  roleName: "ds_read" | "ds_migrator" | "ds_api" | "ds_worker",
  password: string | null,
): Promise<void> {
  const existing = await pool.query<{
    role_exists: boolean;
    role_comment: string | null;
  }>(
    `SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname = $1) AS role_exists,
       (SELECT shobj_description(oid, 'pg_authid') FROM pg_roles WHERE rolname = $1)
         AS role_comment`,
    [roleName],
  );
  if (
    existing.rows[0]?.role_exists &&
    existing.rows[0].role_comment !== MANAGED_ROLE_COMMENT
  ) {
    throw new Error("development_security_role_name_collision");
  }
  if (existing.rows[0]?.role_exists) {
    await assertExpectedRoleMemberships(pool, roleName);
  }
  if (roleName === "ds_read") {
    if (!existing.rows[0]?.role_exists) {
      await pool.query(
        `CREATE ROLE ${quoteIdentifier(roleName)} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`,
      );
    } else {
      await pool.query(
        `ALTER ROLE ${quoteIdentifier(roleName)} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`,
      );
    }
    await pool.query(
      `COMMENT ON ROLE ${quoteIdentifier(roleName)} IS ${quoteLiteral(MANAGED_ROLE_COMMENT)}`,
    );
    return;
  }

  if (!password) throw new Error("development_security_role_password_missing");
  const passwordSql = quoteLiteral(password);
  const roleSql = quoteIdentifier(roleName);
  if (existing.rows[0]?.role_exists) {
    await pool.query(
      `ALTER ROLE ${roleSql} WITH LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD ${passwordSql}`,
    );
    return;
  }
  await pool.query(
    `CREATE ROLE ${roleSql} WITH LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD ${passwordSql}`,
  );
  await pool.query(
    `COMMENT ON ROLE ${roleSql} IS ${quoteLiteral(MANAGED_ROLE_COMMENT)}`,
  );
}

async function assertExpectedRoleMemberships(
  pool: Pool,
  roleName: "ds_read" | "ds_migrator" | "ds_api" | "ds_worker",
): Promise<void> {
  const expected = roleName === "ds_api" ? ["ds_read"] : [];
  const memberships = await pool.query<{
    granted_role: string;
    admin_option: boolean;
  }>(
    `SELECT granted.rolname AS granted_role, membership.admin_option
     FROM pg_auth_members AS membership
     JOIN pg_roles AS granted ON granted.oid = membership.roleid
     JOIN pg_roles AS member ON member.oid = membership.member
     WHERE member.rolname = $1
     ORDER BY granted.rolname`,
    [roleName],
  );
  if (
    memberships.rows.length > 0 &&
    (memberships.rows.length !== expected.length ||
      memberships.rows.some(
        (row, index) =>
          row.granted_role !== expected[index] || row.admin_option,
      ))
  ) {
    if (
      roleName === "ds_worker" &&
      memberships.rows.length === 1 &&
      memberships.rows[0]?.granted_role === "ds_read"
    ) {
      await pool.query("REVOKE ds_read FROM ds_worker");
      return;
    }
    throw new Error("development_security_role_membership_mismatch");
  }
}

async function assertExpectedReadRoleMembers(pool: Pool): Promise<void> {
  const memberships = await pool.query<{
    member_role: string;
    admin_option: boolean;
  }>(
    `SELECT member.rolname AS member_role, membership.admin_option
     FROM pg_auth_members AS membership
     JOIN pg_roles AS granted ON granted.oid = membership.roleid
     JOIN pg_roles AS member ON member.oid = membership.member
     WHERE granted.rolname = 'ds_read'
     ORDER BY member.rolname`,
  );
  if (
    memberships.rows.some(
      ({ member_role, admin_option }) =>
        member_role !== "ds_api" || admin_option,
    )
  ) {
    throw new Error("development_security_role_membership_mismatch");
  }
}

async function ensureDatabase(pool: Pool, databaseName: string): Promise<void> {
  const database = await pool.query<{ owner: string }>(
    `SELECT pg_get_userbyid(datdba) AS owner
     FROM pg_database WHERE datname = $1`,
    [databaseName],
  );
  if (!database.rows[0]) {
    await pool.query(
      `CREATE DATABASE ${quoteIdentifier(databaseName)}
       OWNER ds_migrator TEMPLATE template0 ENCODING 'UTF8'`,
    );
    return;
  }
  if (database.rows[0].owner !== "ds_migrator") {
    throw new Error("development_security_database_owner_mismatch");
  }
}

async function applyRuntimeGrants(pool: Pool): Promise<void> {
  await pool.query(`
    GRANT USAGE ON SCHEMA public TO ds_read, ds_api, ds_worker;
    REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public
      FROM ds_read, ds_api, ds_worker;
    GRANT SELECT (hostname, enrollment, profile_version, opted_out_at)
      ON public.ds_domains TO ds_read;
    GRANT SELECT (
      id, hostname, profile_version, trigger, state, queued_at, finished_at,
      public_error_code, failure_diagnostic, target_url, progress_json
    )
      ON public.ds_scan_jobs TO ds_read;
    GRANT SELECT (id, job_id, hostname, profile_version, scanner_version, vantage,
      trigger, started_at, completed_at, expires_at, verdict, scope_json)
      ON public.ds_scan_runs TO ds_read;
    GRANT SELECT (
      run_id, control_id, status, required, severity, observed_at,
      target_path, method, summary, limitation
    ) ON public.ds_check_results TO ds_read;
    GRANT SELECT ON public.ds_public_check_results TO ds_read;
    GRANT SELECT (run_id, assessment_json, created_at)
      ON public.ds_scan_privacy_assessments TO ds_read;
    GRANT SELECT (run_id, assessment_json, created_at)
      ON public.ds_scan_processor_transparency TO ds_read;
    GRANT SELECT (run_id, assessment_json, created_at)
      ON public.ds_scan_public_policy_transparency TO ds_read;
    GRANT SELECT (run_id, comparison_json, created_at)
      ON public.ds_scan_public_service_comparisons TO ds_read;
    GRANT SELECT (run_id, findings_json, created_at)
      ON public.ds_scan_legal_cookie_findings TO ds_read;
    GRANT SELECT (run_id, catalog_version, created_at)
      ON public.ds_scan_provider_catalog_versions TO ds_read;
    GRANT SELECT (run_id, assessment_json, created_at)
      ON public.ds_scan_first_entry_policy_access TO ds_read;
    GRANT SELECT ON public.ds_provider_catalog_versions,
      public.ds_provider_catalog_active TO ds_worker;
    GRANT SELECT (run_id, summary_json, created_at)
      ON public.ds_scan_internal_audit_public_summaries TO ds_read;
    GRANT SELECT (run_id, diagnostic_json, created_at)
      ON public.ds_scan_internal_audit_diagnostics TO ds_read;

    GRANT SELECT (hostname, policy_version, state, latest_report_id,
      certified_report_id, latest_assessment_status, latest_assessment,
      state_reason, last_checked_at, activated_at, suspended_at)
      ON public.ds_beta_certifications TO ds_read;
    GRANT SELECT, INSERT ON public.ds_report_badges TO ds_api;
    GRANT EXECUTE ON FUNCTION ds_ensure_fresh_scan(text, text, text)
      TO ds_api;
    GRANT EXECUTE ON FUNCTION public.ds_request_on_demand_scan(text)
      TO ds_api;
    GRANT EXECUTE ON FUNCTION public.ds_request_on_demand_target_scan(text, text)
      TO ds_api;
    GRANT EXECUTE ON FUNCTION public.ds_read_public_audit_report(uuid),
      public.ds_read_public_audit_v2_history(text, integer),
      public.ds_enqueue_public_audit(text, text),
      public.ds_read_public_audit_job(text, uuid)
      TO ds_api;
    REVOKE UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA public
      FROM ds_read, ds_api, ds_worker;
    GRANT UPDATE (revoked_at) ON public.ds_report_badges TO ds_api;
    REVOKE INSERT ON ds_scan_runs, ds_check_results, ds_scan_metrics FROM ds_worker;
    REVOKE UPDATE (state, lease_until, lease_token, attempts, available_at,
      finished_at, public_error_code) ON ds_scan_jobs FROM ds_worker;
    REVOKE EXECUTE ON FUNCTION ds_complete_scan(
      uuid, uuid, timestamptz, text, timestamptz, text, jsonb, jsonb, jsonb
    ) FROM ds_worker;
    REVOKE EXECUTE ON FUNCTION ds_complete_scan_with_processor_transparency(
      uuid, uuid, timestamptz, text, timestamptz, text, jsonb, jsonb, jsonb, jsonb, jsonb
    ) FROM ds_worker;
    GRANT EXECUTE ON FUNCTION ds_claim_next_scan(integer),
      ds_renew_scan_lease(uuid, uuid, integer),
      ds_recover_expired_scan_leases(integer),
      public.ds_update_scan_progress(uuid, uuid, jsonb),
      ds_complete_scan_with_privacy(uuid, uuid, timestamptz, text, timestamptz, text, jsonb, jsonb, jsonb, jsonb),
      ds_complete_scan_with_transparency(uuid, uuid, timestamptz, text,
        timestamptz, text, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb)
      TO ds_worker;
    GRANT EXECUTE ON FUNCTION public.ds_claim_next_public_audit(integer),
      public.ds_renew_public_audit_lease(uuid, uuid, integer),
      public.ds_update_public_audit_progress(uuid, uuid, jsonb),
      public.ds_recover_expired_public_audits(integer),
      public.ds_fail_public_audit(uuid, uuid, text),
      public.ds_publish_public_audit_report_v2_under_lease(uuid, uuid, jsonb),
      public.ds_record_public_audit_evidence_publication_v1(uuid, uuid[]),
      public.ds_withdraw_public_audit_evidence_v1(uuid, uuid),
      public.ds_place_public_audit_evidence_hold_v1(uuid, uuid),
      public.ds_lift_public_audit_evidence_hold_v1(uuid, uuid, text, date),
      public.ds_read_public_audit_evidence_retention_v1(uuid, uuid)
      TO ds_worker;
    REVOKE EXECUTE ON FUNCTION ds_complete_scan_with_legal_cookie_findings(
      uuid, uuid, timestamptz, text, timestamptz, text, jsonb, jsonb, jsonb,
      jsonb, jsonb, jsonb, jsonb, jsonb, jsonb
    ) FROM ds_worker;
    GRANT EXECUTE ON FUNCTION public.ds_begin_provider_catalog_refresh(date),
      public.ds_activate_provider_catalog_version(text, jsonb, jsonb, jsonb, date),
      public.ds_seed_provider_catalog_version(text, jsonb, jsonb, jsonb),
      public.ds_fail_provider_catalog_refresh(date, text, jsonb),
      public.ds_add_provider_catalog_discovery_version(text, text, jsonb, jsonb, jsonb, jsonb),
      public.ds_add_provider_catalog_discovery_evidence_version(text, text, jsonb, jsonb, jsonb, jsonb),
      public.ds_complete_scan_with_provider_catalog(
        uuid, uuid, timestamptz, text, timestamptz, text, jsonb, jsonb, jsonb,
        jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, text, jsonb, jsonb
      ) TO ds_worker;
    REVOKE EXECUTE ON FUNCTION public.ds_complete_scan_with_provider_catalog(
      uuid, uuid, timestamptz, text, timestamptz, text, jsonb, jsonb, jsonb,
      jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, text
    ) FROM ds_worker;
    ALTER DEFAULT PRIVILEGES FOR ROLE ds_migrator IN SCHEMA public
      REVOKE SELECT ON TABLES FROM ds_read;
    ALTER DEFAULT PRIVILEGES FOR ROLE ds_migrator IN SCHEMA public
      REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
  `);
}

function buildConnectionUrl(
  baseUrl: string,
  databaseName: string,
  username: string,
  password: string,
): string {
  const databaseUrl = new URL(baseUrl);
  databaseUrl.pathname = `/${databaseName}`;
  databaseUrl.username = username;
  databaseUrl.password = password;
  return databaseUrl.toString();
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((error: unknown) => {
    process.stderr.write(`${describeProvisioningFailure(error)}\n`);
    process.exitCode = 1;
  });
}
