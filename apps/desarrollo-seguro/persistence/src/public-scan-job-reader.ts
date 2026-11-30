import type { Pool } from "pg";
import { parsePublicAuditProgress } from "@desarrolloseguro/core";
import {
  parseOneOf,
  parsePublicScanFailure,
  requireString,
} from "./public-scan-row-parser.js";
import type { PublicScanJobSnapshot } from "./scan-store.js";

export class PostgresPublicScanJobReader {
  constructor(private readonly pool: Pool) {}

  async read(hostname: string, jobId: string): Promise<PublicScanJobSnapshot | null> {
    const result = await this.pool.query<Record<string, unknown>>(
      `SELECT jobs.id AS job_id, jobs.state, jobs.progress_json,
         jobs.public_error_code AS last_failure_code,
         jobs.failure_diagnostic AS last_failure_diagnostic,
         jobs.finished_at AS last_failure_at,
         reports.id AS report_id
       FROM public.ds_scan_jobs AS jobs
       INNER JOIN public.ds_domains AS domains ON domains.hostname = jobs.hostname
         AND domains.opted_out_at IS NULL
       LEFT JOIN public.ds_scan_runs AS reports ON reports.job_id = jobs.id
         AND reports.hostname = jobs.hostname
         AND reports.profile_version = jobs.profile_version
       WHERE jobs.id = $1::uuid AND jobs.hostname = $2
         AND jobs.profile_version = 'domain-v5' AND jobs.trigger = 'requested'
       LIMIT 1`,
      [jobId, hostname],
    );
    const row = result.rows[0];
    if (!row) return null;

    const state = parseOneOf(row.state, ["queued", "running", "completed", "failed"] as const);
    const lastFailure = state === "failed" ? parsePublicScanFailure(row) : null;
    if (state === "failed" && !lastFailure) throw new Error("public_scan_job_failure_missing");

    return {
      jobId: requireString(row.job_id),
      state,
      progress: parsePublicAuditProgress(row.progress_json),
      reportId: row.report_id ? requireString(row.report_id) : null,
      lastFailure: lastFailure ?? null,
    };
  }
}
