import { PUBLIC_AUDIT_REPORT_SUMMARY_VERSION_V1 } from "@desarrolloseguro/core";
import type { Pool } from "pg";
import type { PublicAuditV2ReportReader } from "./public-audit-v2-read.tokens.js";

const MAX_HISTORY = 12;
const REPORT_V1 = "public-audit-published-report-v1";
const REPORT_V2 = "public-audit-published-report-v2";
/** Marca de una fila del historial cuyas columnas no cuadran con su informe: solo identificador y comprobación. */
export const PUBLIC_AUDIT_UNREADABLE_ROW = "public-audit-unreadable-row-v1";

export class StoredRowError extends Error {
  constructor(readonly check: string) {
    super("public_audit_v2_report_row_invalid");
  }
}

export class PostgresPublicAuditV2ReportReader implements PublicAuditV2ReportReader {
  constructor(private readonly pool: Pick<Pool, "query">) {}

  async readReportAggregate(reportId: string): Promise<unknown | null> {
    const result = await this.pool.query<PublicAuditV2ReportRow>(
      "SELECT * FROM public.ds_read_public_audit_report($1::uuid)",
      [reportId],
    );
    const row = result.rows[0];
    return row ? projectStoredRow(row) : null;
  }

  async readReportSummary(reportId: string): Promise<unknown | null> {
    const result = await this.pool.query<PublicAuditReportSummaryRow>(
      "SELECT * FROM public.ds_read_public_audit_report_summary($1::uuid)",
      [reportId],
    );
    const row = result.rows[0];
    return row ? projectSummaryRow(row) : null;
  }

  async readSuperseded(reportId: string): Promise<boolean> {
    const result = await this.pool.query<{ superseded: unknown }>(
      "SELECT public.ds_public_audit_report_superseded($1::uuid) AS superseded",
      [reportId],
    );
    const superseded = result.rows[0]?.superseded;
    if (typeof superseded !== "boolean") invalidRow("superseded");
    return superseded;
  }

  async readHistory(hostname: string, limit: number): Promise<unknown[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_HISTORY) {
      throw new Error("public_audit_v2_history_limit_invalid");
    }
    const result = await this.pool.query<PublicAuditV2ReportRow>(
      "SELECT * FROM public.ds_read_public_audit_v2_history($1, $2)",
      [hostname, limit],
    );
    // H1: una fila incoherente se marca y no impide leer las demás; el servicio decide y registra.
    return result.rows.map((row) => {
      try {
        return projectStoredRow(row);
      } catch (error) {
        if (!(error instanceof StoredRowError)) throw error;
        return {
          contractVersion: PUBLIC_AUDIT_UNREADABLE_ROW,
          reportId: typeof row.report_id === "string" ? row.report_id : null,
          hostname: typeof row.hostname === "string" ? row.hostname : null,
          check: error.check,
        };
      }
    });
  }
}

type PublicAuditV2ReportRow = {
  report_id: unknown;
  hostname: unknown;
  profile_version: unknown;
  status: unknown;
  completed_at: unknown;
  score_value: unknown;
  report_json: unknown;
  run_json: unknown;
  capture_facts_json: unknown;
};

type PublicAuditReportSummaryRow = {
  report_id: unknown;
  hostname: unknown;
  status: unknown;
  completed_at: unknown;
  summary_code: unknown;
  score_value: unknown;
  methodology: unknown;
  score_note: unknown;
  report_sha256: unknown;
};

/** Proyección al contrato; la validación estricta es la del parser de core en el servicio. */
function projectSummaryRow(row: PublicAuditReportSummaryRow): unknown {
  return {
    contractVersion: PUBLIC_AUDIT_REPORT_SUMMARY_VERSION_V1,
    reportId: row.report_id,
    hostname: row.hostname,
    status: row.status,
    completedAt: parseDatabaseTimestamp(row.completed_at),
    summaryCode: row.summary_code,
    score: row.score_value,
    methodology: row.methodology,
    scoreNote: row.score_note,
    reportSha256: row.report_sha256,
  };
}

function projectStoredRow(row: PublicAuditV2ReportRow): unknown {
  if (!isRecord(row.report_json)) invalidRow("report_json");
  if (typeof row.report_id !== "string") invalidRow("report_id_type");
  if (typeof row.hostname !== "string") invalidRow("hostname_type");
  if (typeof row.profile_version !== "string") invalidRow("profile_version_type");
  if (row.status !== "complete" && row.status !== "incomplete") invalidRow("status_type");
  if (typeof row.score_value !== "number" && row.score_value !== null) invalidRow("score_value_type");

  const completedAt = parseDatabaseTimestamp(row.completed_at);
  const report = row.report_json;
  if (report.reportId !== row.report_id) invalidRow("report_id");
  if (report.hostname !== row.hostname) invalidRow("hostname");
  if (report.profileVersion !== row.profile_version) invalidRow("profile_version");
  if (report.status !== row.status) invalidRow("status");
  if (report.completedAt !== completedAt) invalidRow("completed_at");
  if (!isRecord(report.score) || report.score.value !== row.score_value) invalidRow("score_value");

  if (report.policyVersion === REPORT_V1) {
    if (row.run_json !== null || row.capture_facts_json !== null) invalidRow("v1_sidecars");
    return report;
  }
  if (report.policyVersion !== REPORT_V2) invalidRow("policy_version");
  if (!isRecord(row.run_json)) invalidRow("run_json");
  if (!isRecord(row.capture_facts_json)) invalidRow("capture_facts_json");
  return {
    contractVersion: "public-audit-stored-aggregate-v2",
    report,
    run: row.run_json,
    captureFacts: row.capture_facts_json,
  };
}

function parseDatabaseTimestamp(input: unknown): string {
  const date = input instanceof Date ? input : new Date(input as string | number);
  if (!Number.isFinite(date.getTime())) invalidRow("completed_at_type");
  return date.toISOString();
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function invalidRow(check: string): never {
  throw new StoredRowError(check);
}
