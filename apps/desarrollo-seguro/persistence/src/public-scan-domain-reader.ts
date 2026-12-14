import type { Pool } from "pg";
import { parsePublicAuditProgress } from "@desarrolloseguro/core";
import {
  PUBLIC_CHECKS_LATERAL,
  PUBLIC_FIRST_ENTRY_POLICY_ACCESS_LATERAL,
  PUBLIC_INTERNAL_AUDIT_LATERAL,
  PUBLIC_LEGAL_COOKIE_FINDINGS_LATERAL,
  PUBLIC_POLICY_TRANSPARENCY_LATERAL,
  PUBLIC_PRIVACY_LATERAL,
  PUBLIC_PROCESSOR_TRANSPARENCY_LATERAL,
  PUBLIC_PROVIDER_CATALOG_VERSION_LATERAL,
  PUBLIC_REPORT_COLUMNS,
  PUBLIC_SERVICE_COMPARISON_LATERAL,
} from "./public-scan-report-reader.js";
import { publicBetaCertificationColumns } from "./public-beta-certification-reader.js";
import {
  parseEnrollment,
  parseProfileVersion,
  parsePublicScanFailure,
  requireString,
} from "./public-scan-row-parser.js";
import type { PublicDomainSnapshot, PublicScanReport } from "./scan-store.js";

export class PostgresPublicScanDomainReader {
  constructor(
    private readonly pool: Pool,
    private readonly mapReport: (row: Record<string, unknown>) => PublicScanReport,
  ) {}

  async read(
    hostname: string,
    targetPath: string | null,
    normalizedTargetUrl: string | null,
  ): Promise<PublicDomainSnapshot | null> {
    const result = await this.pool.query<Record<string, unknown>>(
      `SELECT domains.hostname, domains.enrollment,
         CASE WHEN $2::text IS NULL THEN domains.profile_version ELSE 'domain-v5' END AS profile_version,
         domains.opted_out_at, active_job.id AS active_job_id,
         active_job.progress_json AS active_progress,
         failed_job.public_error_code AS last_failure_code,
         failed_job.failure_diagnostic AS last_failure_diagnostic,
         failed_job.finished_at AS last_failure_at,
       ${PUBLIC_REPORT_COLUMNS}, check_rows.checks
       FROM public.ds_domains AS domains
       LEFT JOIN LATERAL (
         SELECT id, progress_json FROM public.ds_scan_jobs
         WHERE hostname = domains.hostname
           AND profile_version = CASE WHEN $2::text IS NULL
             THEN domains.profile_version ELSE 'domain-v5' END
           AND state IN ('queued', 'running')
           AND ($3::text IS NULL OR target_url = $3)
         ORDER BY queued_at ASC LIMIT 1
       ) AS active_job ON true
       LEFT JOIN LATERAL (
         SELECT public_error_code, failure_diagnostic, finished_at FROM public.ds_scan_jobs
         WHERE hostname = domains.hostname
           AND profile_version = CASE WHEN $2::text IS NULL
             THEN domains.profile_version ELSE 'domain-v5' END
           AND state = 'failed'
           AND $3::text IS NULL
           AND (profile_version <> 'domain-v5' OR trigger = 'scheduled')
         ORDER BY finished_at DESC NULLS LAST, queued_at DESC LIMIT 1
       ) AS failed_job ON true
       LEFT JOIN LATERAL (
         SELECT id, hostname, profile_version, scanner_version, vantage,
           trigger, started_at, completed_at, expires_at, verdict, scope_json,
           ${publicBetaCertificationColumns("ds_scan_runs")}
         FROM public.ds_scan_runs
         WHERE hostname = domains.hostname
           AND profile_version = CASE WHEN $2::text IS NULL
             THEN domains.profile_version ELSE 'domain-v5' END
           AND ($2::text IS NULL OR scope_json @> jsonb_build_array($2::text))
         ORDER BY completed_at DESC LIMIT 1
       ) AS reports ON true
       ${PUBLIC_CHECKS_LATERAL}
       ${PUBLIC_PRIVACY_LATERAL}
       ${PUBLIC_PROCESSOR_TRANSPARENCY_LATERAL}
       ${PUBLIC_POLICY_TRANSPARENCY_LATERAL}
       ${PUBLIC_SERVICE_COMPARISON_LATERAL}
       ${PUBLIC_LEGAL_COOKIE_FINDINGS_LATERAL}
       ${PUBLIC_PROVIDER_CATALOG_VERSION_LATERAL}
       ${PUBLIC_FIRST_ENTRY_POLICY_ACCESS_LATERAL}
       ${PUBLIC_INTERNAL_AUDIT_LATERAL}
       WHERE domains.hostname = $1`,
      [hostname, targetPath, normalizedTargetUrl],
    );
    const row = result.rows[0];
    if (!row) return null;

    return {
      hostname: requireString(row.hostname),
      enrollment: parseEnrollment(row.enrollment),
      profileVersion: parseProfileVersion(row.profile_version),
      optedOut: row.opted_out_at !== null,
      activeJobId: row.active_job_id ? requireString(row.active_job_id) : null,
      activeProgress: parsePublicAuditProgress(row.active_progress),
      lastReport: row.report_id ? this.mapReport(row) : null,
      lastFailure: parsePublicScanFailure(row),
    };
  }
}
