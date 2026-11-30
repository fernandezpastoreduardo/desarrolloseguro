import type { Pool } from "pg";
import type { PublicScanReport } from "./scan-store.js";

const MAX_PUBLIC_HISTORY_LIMIT = 12;

export const PUBLIC_REPORT_COLUMNS = `
  reports.id AS report_id,
  reports.hostname AS report_hostname,
  reports.profile_version AS report_profile_version,
  reports.scanner_version AS report_scanner_version,
  reports.vantage AS report_vantage,
  reports.trigger AS report_trigger,
  reports.started_at AS report_started_at,
  reports.completed_at AS report_completed_at,
  reports.expires_at AS report_expires_at,
  reports.verdict AS report_verdict,
  reports.scope_json AS report_scope,
  first_entry_policy_row.assessment_json AS report_first_entry_policy_access,
  catalog_version_row.catalog_version AS report_provider_catalog_version,
  internal_audit_row.summary_json AS report_internal_audit_summary,
  privacy_row.assessment_json AS report_privacy_assessment,
  processor_row.assessment_json AS report_processor_transparency,
  public_policy_row.assessment_json AS report_public_policy_transparency,
  service_comparison_row.comparison_json AS report_public_service_comparison,
  legal_cookie_row.findings_json AS report_legal_cookie_findings,
  (SELECT c.state FROM public.ds_beta_certifications AS c
   WHERE c.hostname = reports.hostname AND c.policy_version = 'beta-0.1') AS certification_state,
  (SELECT c.latest_assessment_status FROM public.ds_beta_certifications AS c
   WHERE c.hostname = reports.hostname AND c.policy_version = 'beta-0.1') AS certification_assessment_status,
  (SELECT c.latest_assessment FROM public.ds_beta_certifications AS c
   WHERE c.hostname = reports.hostname AND c.policy_version = 'beta-0.1') AS certification_assessment,
  (SELECT c.last_checked_at FROM public.ds_beta_certifications AS c
   WHERE c.hostname = reports.hostname AND c.policy_version = 'beta-0.1') AS certification_last_checked_at,
  (SELECT c.certified_report_id FROM public.ds_beta_certifications AS c
   WHERE c.hostname = reports.hostname AND c.policy_version = 'beta-0.1') AS certification_report_id`;

export const PUBLIC_CHECKS_LATERAL = `LEFT JOIN LATERAL (
  SELECT jsonb_agg(jsonb_build_object(
    'controlId', control_id,
    'status', status,
    'required', required,
    'severity', severity,
    'observedAt', observed_at,
    'targetPath', target_path,
    'method', method,
    'summary', summary,
    'limitation', limitation,
    'evidence', evidence_json
  ) ORDER BY target_path, control_id, method) AS checks
  FROM public.ds_public_check_results WHERE run_id = reports.id
) AS check_rows ON true`;
export const PUBLIC_PRIVACY_LATERAL = `LEFT JOIN LATERAL (
  SELECT assessment_json
  FROM public.ds_scan_privacy_assessments
  WHERE run_id = reports.id
) AS privacy_row ON true`;
export const PUBLIC_PROCESSOR_TRANSPARENCY_LATERAL = `LEFT JOIN LATERAL (
  SELECT assessment_json
  FROM public.ds_scan_processor_transparency
  WHERE run_id = reports.id
) AS processor_row ON true`;
export const PUBLIC_POLICY_TRANSPARENCY_LATERAL = `LEFT JOIN LATERAL (
  SELECT assessment_json
  FROM public.ds_scan_public_policy_transparency
  WHERE run_id = reports.id
) AS public_policy_row ON true`;
export const PUBLIC_SERVICE_COMPARISON_LATERAL = `LEFT JOIN LATERAL (
  SELECT comparison_json
  FROM public.ds_scan_public_service_comparisons
  WHERE run_id = reports.id
) AS service_comparison_row ON true`;
export const PUBLIC_LEGAL_COOKIE_FINDINGS_LATERAL = `LEFT JOIN LATERAL (
  SELECT findings_json FROM public.ds_scan_legal_cookie_findings WHERE run_id = reports.id
) AS legal_cookie_row ON true`;
export const PUBLIC_PROVIDER_CATALOG_VERSION_LATERAL = `LEFT JOIN LATERAL (
  SELECT catalog_version FROM public.ds_scan_provider_catalog_versions WHERE run_id = reports.id
) AS catalog_version_row ON true`;
export const PUBLIC_FIRST_ENTRY_POLICY_ACCESS_LATERAL = `LEFT JOIN LATERAL (
  SELECT assessment_json FROM public.ds_scan_first_entry_policy_access WHERE run_id = reports.id
) AS first_entry_policy_row ON true`;
export const PUBLIC_INTERNAL_AUDIT_LATERAL = `LEFT JOIN LATERAL (
  SELECT summary_json
  FROM public.ds_scan_internal_audit_public_summaries
  WHERE run_id = reports.id
) AS internal_audit_row ON true`;

const PUBLIC_REPORT_FROM = `
       FROM public.ds_scan_runs AS reports
       INNER JOIN public.ds_domains AS domains
         ON domains.hostname = reports.hostname
       ${PUBLIC_CHECKS_LATERAL}
       ${PUBLIC_PRIVACY_LATERAL}
       ${PUBLIC_PROCESSOR_TRANSPARENCY_LATERAL}
       ${PUBLIC_POLICY_TRANSPARENCY_LATERAL}
       ${PUBLIC_SERVICE_COMPARISON_LATERAL}
       ${PUBLIC_LEGAL_COOKIE_FINDINGS_LATERAL}
       ${PUBLIC_PROVIDER_CATALOG_VERSION_LATERAL}
       ${PUBLIC_FIRST_ENTRY_POLICY_ACCESS_LATERAL}
       ${PUBLIC_INTERNAL_AUDIT_LATERAL}`;

export class PostgresPublicScanReportReader {
  constructor(
    private readonly pool: Pool,
    private readonly mapRow: (row: Record<string, unknown>) => PublicScanReport,
  ) {}

  async readById(reportId: string): Promise<PublicScanReport | null> {
    const result = await this.pool.query<Record<string, unknown>>(
      `SELECT ${PUBLIC_REPORT_COLUMNS}, check_rows.checks${PUBLIC_REPORT_FROM}
       WHERE reports.id = $1::uuid
         AND domains.opted_out_at IS NULL`,
      [reportId],
    );
    const row = result.rows[0];
    return row ? this.mapRow(row) : null;
  }

  async readHistory(hostname: string, limit: number): Promise<PublicScanReport[]> {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_PUBLIC_HISTORY_LIMIT) {
      throw new Error("invalid_public_history_limit");
    }
    const result = await this.pool.query<Record<string, unknown>>(
      `SELECT ${PUBLIC_REPORT_COLUMNS}, check_rows.checks${PUBLIC_REPORT_FROM}
       WHERE reports.hostname = $1
         AND reports.profile_version IN ('domain-v1', 'domain-v2', 'domain-v3', 'domain-v4')
         AND domains.opted_out_at IS NULL
       ORDER BY reports.completed_at DESC
       LIMIT $2`,
      [hostname, limit],
    );
    return result.rows.map((row) => this.mapRow(row));
  }
}
