import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Pool } from "pg";

const MIGRATIONS = [
  { version: "001_scan_storage", file: "001_scan_storage.sql" },
  { version: "002_owner_only_retention", file: "002_owner_only_retention.sql" },
  {
    version: "003_guarded_worker_operations",
    file: "003_guarded_worker_operations.sql",
  },
  { version: "004_scan_payload_guards", file: "004_scan_payload_guards.sql" },
  {
    version: "005_controls_v2_route_coverage",
    file: "005_controls_v2_route_coverage.sql",
  },
  {
    version: "006_controls_v3_https_headers",
    file: "006_controls_v3_https_headers.sql",
  },
  { version: "007_transport_v1", file: "007_transport_v1.sql" },
  { version: "008_bounded_scan_retries", file: "008_bounded_scan_retries.sql" },
  { version: "009_single_global_scan_slot", file: "009_single_global_scan_slot.sql" },
  {
    version: "010_shared_scan_admission_quotas",
    file: "010_shared_scan_admission_quotas.sql",
  },
  {
    version: "011_harden_scan_admission",
    file: "011_harden_scan_admission.sql",
  },
  {
    version: "012_temporarily_disable_scan_cooldown",
    file: "012_temporarily_disable_scan_cooldown.sql",
  },
  {
    version: "013_temporarily_disable_report_cache",
    file: "013_temporarily_disable_report_cache.sql",
  },
  {
    version: "014_domain_v1_initial_cookie_evidence",
    file: "014_domain_v1_initial_cookie_evidence.sql",
  },
  {
    version: "015_domain_v1_for_existing_domains",
    file: "015_domain_v1_for_existing_domains.sql",
  },
  { version: "016_report_badges", file: "016_report_badges.sql" },
  {
    version: "017_safe_scan_failure_categories",
    file: "017_safe_scan_failure_categories.sql",
  },
  {
    version: "018_domain_v2_tracking_performance",
    file: "018_domain_v2_tracking_performance.sql",
  },
  {
    version: "019_domain_v3_tls_version_matrix",
    file: "019_domain_v3_tls_version_matrix.sql",
  },
  {
    version: "020_tls_probe_diagnostic_evidence",
    file: "020_tls_probe_diagnostic_evidence.sql",
  },
  { version: "021_safe_scan_failure_diagnostics", file: "021_safe_scan_failure_diagnostics.sql" },
  {
    version: "022_tls_probe_summary_contract",
    file: "022_tls_probe_summary_contract.sql",
  },
  {
    version: "023_beta_certification_lifecycle",
    file: "023_beta_certification_lifecycle.sql",
  },
  {
    version: "024_public_report_inactivity_retention",
    file: "024_public_report_inactivity_retention.sql",
  },
  {
    version: "025_enable_public_scan_admission_policies",
    file: "025_enable_public_scan_admission_policies.sql",
  },
  {
    version: "026_certification_audit_scheduler",
    file: "026_certification_audit_scheduler.sql",
  },
  {
    version: "027_retry_after_failed_scan",
    file: "027_retry_after_failed_scan.sql",
  },
  {
    version: "028_guard_certification_report_order",
    file: "028_guard_certification_report_order.sql",
  },
  {
    version: "029_temporarily_disable_scan_admission_window",
    file: "029_temporarily_disable_scan_admission_window.sql",
  },
  {
    version: "030_temporarily_disable_report_cache",
    file: "030_temporarily_disable_report_cache.sql",
  },
  {
    version: "031_grumphya_hostname_redirect_evidence",
    file: "031_grumphya_hostname_redirect_evidence.sql",
  },
  {
    version: "032_solistos_privacy_assessments",
    file: "032_solistos_privacy_assessments.sql",
  },
  {
    version: "033_certification_refresh_headroom",
    file: "033_certification_refresh_headroom.sql",
  },
  {
    version: "034_coordinator_failure_diagnostics",
    file: "034_coordinator_failure_diagnostics.sql",
  },
  {
    version: "035_processor_transparency_reports",
    file: "035_processor_transparency_reports.sql",
  },
  {
    version: "036_self_domain_processor_transparency",
    file: "036_self_domain_processor_transparency.sql",
  },
  {
    version: "037_public_internal_audit_summary",
    file: "037_public_internal_audit_summary.sql",
  },
  {
    version: "038_public_policy_transparency_domain_v4",
    file: "038_public_policy_transparency_domain_v4.sql",
  },
  {
    version: "039_public_policy_transparency",
    file: "039_public_policy_transparency.sql",
  },
  {
    version: "040_public_probe_error_diagnostics",
    file: "040_public_probe_error_diagnostics.sql",
  },
  {
    version: "041_privacy_probe_error_summary",
    file: "041_privacy_probe_error_summary.sql",
  },
  {
    version: "042_public_service_comparisons",
    file: "042_public_service_comparisons.sql",
  },
  { version: "043_legal_cookie_findings", file: "043_legal_cookie_findings.sql" },
  { version: "044_provider_catalog_versions", file: "044_provider_catalog_versions.sql" },
  { version: "045_first_entry_policy_access", file: "045_first_entry_policy_access.sql" },
  { version: "046_provider_catalog_discoveries", file: "046_provider_catalog_discoveries.sql" },
  { version: "047_provider_discovery_optional_path", file: "047_provider_discovery_optional_path.sql" },
  { version: "048_provider_catalog_discovery_evidence_merge", file: "048_provider_catalog_discovery_evidence_merge.sql" },
  { version: "049_provider_discovery_document_facts", file: "049_provider_discovery_document_facts.sql" },
  { version: "050_information_notice_policy_access", file: "050_information_notice_policy_access.sql" },
  { version: "051_first_entry_policy_visit", file: "051_first_entry_policy_visit.sql" },
  { version: "052_scan_payload_diagnostics", file: "052_scan_payload_diagnostics.sql" },
  { version: "053_transport_failed_summary_parity", file: "053_transport_failed_summary_parity.sql" },
  { version: "054_runtime_failure_phases", file: "054_runtime_failure_phases.sql" },
  { version: "055_runtime_boundary_diagnostics", file: "055_runtime_boundary_diagnostics.sql" },
  { version: "056_isolated_executor_diagnostics", file: "056_isolated_executor_diagnostics.sql" },
  { version: "057_worker_composition_diagnostics", file: "057_worker_composition_diagnostics.sql" },
  { version: "058_document_discovery_diagnostics", file: "058_document_discovery_diagnostics.sql" },
  { version: "059_catalog_rejection_diagnostics", file: "059_catalog_rejection_diagnostics.sql" },
  { version: "060_service_comparison_provider_documentation", file: "060_service_comparison_provider_documentation.sql" },
  { version: "061_legal_cookie_blocked_request_evidence", file: "061_legal_cookie_blocked_request_evidence.sql" },
  { version: "062_public_browser_evidence_contract", file: "062_public_browser_evidence_contract.sql" },
  { version: "063_exact_target_url_jobs", file: "063_exact_target_url_jobs.sql" },
  { version: "064_target_url_admission_cooldown", file: "064_target_url_admission_cooldown.sql" },
  { version: "065_deploy_refresh_scan_admission", file: "065_deploy_refresh_scan_admission.sql" },
  { version: "066_domain_v5_persistence_contract", file: "066_domain_v5_persistence_contract.sql" },
  { version: "067_domain_v5_browser_summary_contract", file: "067_domain_v5_browser_summary_contract.sql" },
  { version: "068_public_audit_progress", file: "068_public_audit_progress.sql" },
  { version: "069_domain_v5_host_check_scope", file: "069_domain_v5_host_check_scope.sql" },
  { version: "070_domain_v5_mobile_lighthouse_metrics", file: "070_domain_v5_mobile_lighthouse_metrics.sql" },
  { version: "071_domain_v5_mobile_score_version", file: "071_domain_v5_mobile_score_version.sql" },
  { version: "072_privacy_v2_cookie_audit", file: "072_privacy_v2_cookie_audit.sql" },
  { version: "073_domain_v5_performance_diagnostics", file: "073_domain_v5_performance_diagnostics.sql" },
  { version: "074_runtime_broker_startup_diagnostics", file: "074_runtime_broker_startup_diagnostics.sql" },
  { version: "070_temporary_fresh_report_refresh", file: "070_temporary_fresh_report_refresh.sql" },
  { version: "075_generic_www_redirect_evidence", file: "075_generic_www_redirect_evidence.sql" },
  { version: "076_domain_v5_performance_summary_contract", file: "076_domain_v5_performance_summary_contract.sql" },
  { version: "077_internal_audit_diagnostics", file: "077_internal_audit_diagnostics.sql" },
  { version: "078_probe_error_summary_precedence", file: "078_probe_error_summary_precedence.sql" },
  { version: "079_domain_v5_performance_probe_error", file: "079_domain_v5_performance_probe_error.sql" },
  { version: "080_domain_v5_performance_pass_evidence", file: "080_domain_v5_performance_pass_evidence.sql" },
  { version: "081_privacy_v3_cookie_only_information_notice", file: "081_privacy_v3_cookie_only_information_notice.sql" },
  { version: "082_domain_v5_performance_probe_error_fail", file: "082_domain_v5_performance_probe_error_fail.sql" },
  { version: "083_public_page_response_bytes_budget", file: "083_public_page_response_bytes_budget.sql" },
  { version: "084_allow_partial_public_service_evidence", file: "084_allow_partial_public_service_evidence.sql" },
  { version: "085_public_audit_published_reports", file: "085_public_audit_published_reports.sql" },
  { version: "086_public_audit_jobs", file: "086_public_audit_jobs.sql" },
  { version: "087_allow_public_reports_for_monitored_domains", file: "087_allow_public_reports_for_monitored_domains.sql" },
  { version: "088_bind_public_audit_report_to_run", file: "088_bind_public_audit_report_to_run.sql" },
  { version: "089_atomic_public_audit_publish", file: "089_atomic_public_audit_publish.sql" },
  { version: "090_public_audit_report_v2", file: "090_public_audit_report_v2.sql" },
  { version: "091_distinct_public_audit_v2_report_id", file: "091_distinct_public_audit_v2_report_id.sql" },
  { version: "092_public_audit_v2_read_history", file: "092_public_audit_v2_read_history.sql" },
  { version: "093_probe_error_failure_details", file: "093_probe_error_failure_details.sql" },
  { version: "094_public_audit_admission_legacy_domain_profile", file: "094_public_audit_admission_legacy_domain_profile.sql" },
  { version: "095_public_audit_evidence_retention", file: "095_public_audit_evidence_retention.sql" },
  { version: "096_privacy_observation_failure_diagnostics", file: "096_privacy_observation_failure_diagnostics.sql" },
  { version: "097_public_audit_reserved_hostname_suffix", file: "097_public_audit_reserved_hostname_suffix.sql" },
  { version: "098_public_audit_failure_category", file: "098_public_audit_failure_category.sql" },
  { version: "099_public_audit_failure_category_retention", file: "099_public_audit_failure_category_retention.sql" },
  { version: "100_public_audit_failure_category_closed_paths", file: "100_public_audit_failure_category_closed_paths.sql" },
  { version: "101_public_audit_recent_report_gate", file: "101_public_audit_recent_report_gate.sql" },
  { version: "102_public_audit_queue_ahead", file: "102_public_audit_queue_ahead.sql" },
  { version: "103_public_audit_admission_hardening", file: "103_public_audit_admission_hardening.sql" },
  { version: "104_public_audit_stale_domain_purge", file: "104_public_audit_stale_domain_purge.sql" },
  { version: "105_public_audit_visual_evidence", file: "105_public_audit_visual_evidence.sql" },
  { version: "106_public_audit_report_retention", file: "106_public_audit_report_retention.sql" },
  { version: "107_public_audit_report_retention_hold", file: "107_public_audit_report_retention_hold.sql" },
  { version: "108_public_audit_failure_stage", file: "108_public_audit_failure_stage.sql" },
  { version: "109_public_audit_report_rectification", file: "109_public_audit_report_rectification.sql" },
  { version: "110_public_audit_summary_coverage", file: "110_public_audit_summary_coverage.sql" },
  { version: "114_report_badge_without_expiry", file: "114_report_badge_without_expiry.sql" },
  { version: "115_public_audit_inactivity_keeps_reports", file: "115_public_audit_inactivity_keeps_reports.sql" },
  { version: "117_retention_custody_and_metrics", file: "117_retention_custody_and_metrics.sql" },
] as const;

export const DEVELOPMENT_SECURITY_MIGRATION_COUNT = MIGRATIONS.length;

export interface MigrationRegistryEntry {
  readonly version: string;
  readonly file: string;
}

/**
 * Rejects a malformed migration registry before any SQL runs.
 *
 * The array is the source order of the migrations. It must have strictly increasing
 * numeric prefixes, no duplicate versions, and each file must be `<version>.sql`.
 * Gaps (e.g. 108, 111-113 reserved by other branches) are legitimate and not checked.
 *
 * What is deliberately NOT checked: a pending migration whose number is lower than one
 * already recorded in `ds_schema_migrations`. Production may apply migrations in two
 * batches: a batch that ships 106/107 can land before a batch that ships 103/105/110, so
 * a lower number can be pending while a higher one is applied. The ledger is the source
 * of truth per version; pending migrations run in array order. Rejecting this case would
 * block a legitimate two-batch deployment. The two-batch run was checked on PostgreSQL 19
 * in the INT3 rehearsal (combined branches), not in this branch alone.
 */
export function assertMigrationOrder(
  migrations: readonly MigrationRegistryEntry[],
): void {
  const seen = new Set<string>();
  let previousNumber = Number.NaN;
  let previousVersion = "";
  for (const { version, file } of migrations) {
    const match = /^(\d{3})_[a-z0-9_]+$/.exec(version);
    if (!match) {
      throw new Error(`migration_registry_bad_version: ${version}`);
    }
    if (seen.has(version)) {
      throw new Error(`migration_registry_duplicate: ${version}`);
    }
    seen.add(version);
    if (file !== `${version}.sql`) {
      throw new Error(
        `migration_registry_file_mismatch: ${version} (file ${file})`,
      );
    }
    if (LEGACY_OUT_OF_ORDER_VERSIONS.has(version)) {
      // Position kept on purpose; the number is not used as the order baseline.
      continue;
    }
    const number = Number(match[1]);
    if (number <= previousNumber) {
      throw new Error(
        `migration_registry_out_of_order: ${version} (after ${previousVersion})`,
      );
    }
    previousNumber = number;
    previousVersion = version;
  }
}

/**
 * Entries already in origin/main and already applied in production, placed after a
 * higher number (070 sits after 074). Their array position is the order fresh databases
 * use today, so moving them would change deployments. Do not add to this set without a
 * decision: any new out-of-order entry must fail `assertMigrationOrder`.
 */
const LEGACY_OUT_OF_ORDER_VERSIONS: ReadonlySet<string> = new Set([
  "070_temporary_fresh_report_refresh",
]);

const MIGRATION_LOCK_ID = 728194032;

export async function runDevelopmentSecurityMigrations(
  pool: Pool,
): Promise<void> {
  assertMigrationOrder(MIGRATIONS);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [MIGRATION_LOCK_ID]);
    await client.query(
      `CREATE TABLE IF NOT EXISTS ds_schema_migrations (
         version text PRIMARY KEY,
         applied_at timestamptz NOT NULL DEFAULT now()
       )`,
    );

    for (const migration of MIGRATIONS) {
      const applied = await client.query(
        "SELECT version FROM ds_schema_migrations WHERE version = $1",
        [migration.version],
      );
      if (applied.rowCount) continue;

      const migrationPath = new URL(
        `../migrations/${migration.file}`,
        import.meta.url,
      );
      const sql = await readFile(fileURLToPath(migrationPath), "utf8");
      await client.query(sql);
      await client.query(
        "INSERT INTO ds_schema_migrations(version) VALUES($1)",
        [migration.version],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
