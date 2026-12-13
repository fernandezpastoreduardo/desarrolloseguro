import type { Pool } from "pg";
import {
  normalizeHostname,
  parsePublicAuditCaptureDeterministicFactsV2,
  parsePublicAuditPublishedReportV1,
  parsePublicAuditPublishedReportV2,
  parsePublicAuditRunV2,
  parsePublicAuditStoredReportV2,
  type PublicAuditCausalGroupValidationContextV2,
  type PublicAuditFactGroupV2,
  type PublicAuditPublishedReportV2,
  type PublicAuditRequestedUrl404AdmissionContextV1,
  type PublicAuditRunV2,
} from "@desarrolloseguro/core";

const HISTORY_LIMIT = 12;
const MAX_STORED_AGGREGATE_BYTES = 16 * 1024 * 1024;

export type PublicAuditStoredAggregateV2 = {
  contractVersion: "public-audit-stored-aggregate-v2";
  run: PublicAuditRunV2;
  captureFacts: ReturnType<typeof parsePublicAuditCaptureDeterministicFactsV2>;
  report: PublicAuditPublishedReportV2;
};

export type PublicAuditStoredReport =
  | ReturnType<typeof parsePublicAuditPublishedReportV1>
  | PublicAuditStoredAggregateV2;

export type PublicAuditCausalValidationV2 = {
  causalRuleRefs: readonly string[];
  validateCausalGroup: (
    group: PublicAuditFactGroupV2,
    context: PublicAuditCausalGroupValidationContextV2,
  ) => boolean;
};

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

  async publishV2UnderLease(
    jobId: string,
    leaseToken: string,
    input: unknown,
    causalValidation: PublicAuditCausalValidationV2,
    requestedUrl404Context: PublicAuditRequestedUrl404AdmissionContextV1,
  ): Promise<string> {
    if (!isUuid(jobId) || !isUuid(leaseToken)) {
      throw new Error("invalid_public_audit_lease_identity");
    }
    const aggregate = parseInputAggregate(input, causalValidation, requestedUrl404Context);
    assertAggregateSize(aggregate);
    const result = await this.pool.query<{ report_id: string }>(
      "SELECT public.ds_publish_public_audit_report_v2_under_lease($1, $2, $3::jsonb) AS report_id",
      [jobId, leaseToken, JSON.stringify({
        run: aggregate.run,
        captureFacts: aggregate.captureFacts,
        report: aggregate.report,
      })],
    );
    const reportId = result.rows[0]?.report_id;
    if (reportId !== aggregate.report.reportId) throw new Error("public_audit_report_write_failed");
    return reportId;
  }

  async readById(reportId: string, causalRuleRefs: readonly string[] = []): Promise<PublicAuditStoredReport | null> {
    if (!isUuid(reportId)) throw new Error("invalid_public_audit_report_id");
    const result = await this.pool.query<ReportRow>(
      "SELECT * FROM public.ds_read_public_audit_report($1::uuid)",
      [reportId],
    );
    const row = result.rows[0];
    return row ? parseRow(row, causalRuleRefs) : null;
  }

  async readHistory(
    hostname: string,
    limit = HISTORY_LIMIT,
    causalRuleRefs: readonly string[] = [],
  ): Promise<PublicAuditStoredReport[]> {
    if (!isCanonicalHostname(hostname)) throw new Error("invalid_public_audit_hostname");
    if (!Number.isInteger(limit) || limit < 1 || limit > HISTORY_LIMIT) {
      throw new Error("invalid_public_audit_history_limit");
    }
    const result = await this.pool.query<ReportRow>(
      "SELECT * FROM public.ds_read_public_audit_history($1, $2)",
      [hostname, limit],
    );
    return result.rows.map((row) => parseRow(row, causalRuleRefs));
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
  run_json: unknown | null;
  capture_facts_json: unknown | null;
};

function parseRow(row: ReportRow, causalRuleRefs: readonly string[]): PublicAuditStoredReport {
  let report: ReturnType<typeof parsePublicAuditPublishedReportV1> | PublicAuditPublishedReportV2;
  let completedAt: string;
  try {
    const reportPolicyVersion = isRecord(row.report_json) ? row.report_json.policyVersion : undefined;
    if (reportPolicyVersion === "public-audit-published-report-v1") {
      if (row.run_json !== null || row.capture_facts_json !== null) throw new Error("unexpected_v2_sidecar");
      report = parsePublicAuditPublishedReportV1(row.report_json);
    } else if (reportPolicyVersion === "public-audit-published-report-v2") {
      if (row.run_json === null || row.capture_facts_json === null) throw new Error("missing_v2_sidecar");
      const captureFacts = parsePublicAuditCaptureDeterministicFactsV2(row.capture_facts_json);
      const run = parsePublicAuditRunV2(row.run_json, { facts: captureFacts });
      report = parsePublicAuditStoredReportV2(row.report_json, { run, causalRuleRefs });
      const aggregate = { run, captureFacts, report };
      assertAggregateSize(aggregate);
      completedAt = parseCompletedAt(row.completed_at);
      assertReportColumns(row, report, completedAt);
      return { contractVersion: "public-audit-stored-aggregate-v2", ...aggregate };
    } else {
      throw new Error("unknown_public_audit_report_version");
    }
    completedAt = row.completed_at instanceof Date
      ? row.completed_at.toISOString()
      : new Date(row.completed_at).toISOString();
  } catch {
    throw new Error("public_audit_report_row_invalid");
  }
  try {
    assertReportColumns(row, report, completedAt);
  } catch {
    throw new Error("public_audit_report_row_invalid");
  }
  return report;
}

function parseInputAggregate(
  input: unknown,
  causalValidation: PublicAuditCausalValidationV2,
  requestedUrl404Context: PublicAuditRequestedUrl404AdmissionContextV1,
): {
  run: PublicAuditRunV2;
  captureFacts: ReturnType<typeof parsePublicAuditCaptureDeterministicFactsV2>;
  report: PublicAuditPublishedReportV2;
} {
  try {
    if (!isRecord(input) || !hasExactKeys(input, ["run", "captureFacts", "report"]) ||
        !isRecord(causalValidation) || !Array.isArray(causalValidation.causalRuleRefs) ||
        typeof causalValidation.validateCausalGroup !== "function") invalidAggregate();
    const captureFacts = parsePublicAuditCaptureDeterministicFactsV2(input.captureFacts);
    const run = parsePublicAuditRunV2(input.run, { facts: captureFacts });
    if (!isRequestedUrl404AdmissionContext(requestedUrl404Context, run.hostname,
      run.deterministicMeasurements.requestId)) invalidAggregate();
    const report = parsePublicAuditPublishedReportV2(input.report, {
      run,
      causalRuleRefs: causalValidation.causalRuleRefs,
      validateCausalGroup: causalValidation.validateCausalGroup,
      requestedUrl404Context,
    });
    if (report.runId !== run.runId) invalidAggregate();
    return { run, captureFacts, report };
  } catch {
    throw new Error("public_audit_published_report_v2_invalid");
  }
}

function isRequestedUrl404AdmissionContext(
  input: PublicAuditRequestedUrl404AdmissionContextV1,
  hostname: string,
  requestId: string,
): boolean {
  try {
    if (!isRecord(input) || !hasExactKeys(input, ["requestId", "targetUrl", "openedTargetUrls"]) ||
        input.requestId !== requestId || typeof input.targetUrl !== "string" || !isRecord(input.openedTargetUrls) ||
        !hasExactKeys(input.openedTargetUrls, ["reject", "accept_withdraw"]) ||
        input.openedTargetUrls.reject !== input.targetUrl || input.openedTargetUrls.accept_withdraw !== input.targetUrl) {
      return false;
    }
    const target = new URL(input.targetUrl);
    return (target.protocol === "http:" || target.protocol === "https:") && target.username === "" &&
      target.password === "" && target.hash === "" && target.toString() === input.targetUrl &&
      normalizeHostname(target.hostname) === hostname;
  } catch {
    return false;
  }
}

function assertAggregateSize(aggregate: {
  run: unknown;
  captureFacts: unknown;
  report: unknown;
}): void {
  if (Buffer.byteLength(JSON.stringify(aggregate), "utf8") > MAX_STORED_AGGREGATE_BYTES) {
    throw new Error("public_audit_report_aggregate_too_large");
  }
}

function parseCompletedAt(value: string | Date): string {
  const completedAt = value instanceof Date ? value.toISOString() : new Date(value).toISOString();
  if (!Number.isFinite(Date.parse(completedAt))) invalidAggregate();
  return completedAt;
}

function assertReportColumns(
  row: ReportRow,
  report: ReturnType<typeof parsePublicAuditPublishedReportV1> | PublicAuditPublishedReportV2,
  completedAt: string,
): void {
  if (row.report_id !== report.reportId || row.hostname !== report.hostname ||
      row.profile_version !== report.profileVersion || row.status !== report.status ||
      completedAt !== report.completedAt || row.score_value !== report.score.value) invalidAggregate();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  return Reflect.ownKeys(value).length === expected.length &&
    Reflect.ownKeys(value).every((key) => typeof key === "string" && expected.includes(key));
}

function invalidAggregate(): never {
  throw new Error("invalid_public_audit_v2_aggregate");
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
