import type { Pool } from "pg";
import { normalizeHostname, parsePublicAuditPublishedReportV1 } from "@desarrolloseguro/core";

const HISTORY_LIMIT = 12;

export class PostgresPublicAuditReportStore {
  constructor(private readonly pool: Pick<Pool, "query">) {}

  async publishUnderLease(jobId: string, leaseToken: string, input: unknown): Promise<string> {
    if (!isUuid(jobId) || !isUuid(leaseToken)) {
      throw new Error("invalid_public_audit_lease_identity");
    }
    const report = parsePublicAuditPublishedReportV1(input);
    if (!isUuid(report.reportId) || report.reportId !== report.reportId.toLowerCase()) {
      throw new Error("public_audit_published_report_invalid");
    }
    const result = await this.pool.query<{ report_id: string }>(
      "SELECT public.ds_publish_public_audit_report_under_lease($1, $2, $3::jsonb) AS report_id",
      [jobId, leaseToken, JSON.stringify(report)],
    );
    const reportId = result.rows[0]?.report_id;
    if (reportId !== report.reportId) throw new Error("public_audit_report_write_failed");
    return reportId;
  }

  async readById(reportId: string): Promise<ReturnType<typeof parsePublicAuditPublishedReportV1> | null> {
    if (!isUuid(reportId)) throw new Error("invalid_public_audit_report_id");
    const result = await this.pool.query<ReportRow>(
      "SELECT * FROM public.ds_read_public_audit_report($1::uuid)",
      [reportId],
    );
    const row = result.rows[0];
    return row ? parseRow(row) : null;
  }

  async readHistory(hostname: string, limit = HISTORY_LIMIT): Promise<ReturnType<typeof parsePublicAuditPublishedReportV1>[]> {
    if (!isCanonicalHostname(hostname)) throw new Error("invalid_public_audit_hostname");
    if (!Number.isInteger(limit) || limit < 1 || limit > HISTORY_LIMIT) {
      throw new Error("invalid_public_audit_history_limit");
    }
    const result = await this.pool.query<ReportRow>(
      "SELECT * FROM public.ds_read_public_audit_history($1, $2)",
      [hostname, limit],
    );
    return result.rows.map(parseRow);
  }
}

type ReportRow = {
  report_id: string;
  hostname: string;
  profile_version: string;
  status: string;
  completed_at: string | Date;
  score_value: number | null;
  report_json: unknown;
};

function parseRow(row: ReportRow) {
  let report: ReturnType<typeof parsePublicAuditPublishedReportV1>;
  let completedAt: string;
  try {
    report = parsePublicAuditPublishedReportV1(row.report_json);
    completedAt = row.completed_at instanceof Date
      ? row.completed_at.toISOString()
      : new Date(row.completed_at).toISOString();
  } catch {
    throw new Error("public_audit_report_row_invalid");
  }
  if (
    row.report_id !== report.reportId || row.hostname !== report.hostname ||
    row.profile_version !== report.profileVersion || row.status !== report.status ||
    completedAt !== report.completedAt || row.score_value !== report.score.value
  ) throw new Error("public_audit_report_row_invalid");
  return report;
}

function isUuid(value: string): boolean {
  return value === value.toLowerCase() && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value);
}

function isCanonicalHostname(value: string): boolean {
  try {
    return normalizeHostname(value) === value;
  } catch {
    return false;
  }
}
