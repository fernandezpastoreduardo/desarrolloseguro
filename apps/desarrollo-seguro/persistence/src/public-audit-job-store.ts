import type { Pool } from "pg";
import { normalizeHostname } from "@desarrolloseguro/core";

const PROFILE_VERSION = "public-audit-v1" as const;
const MIN_LEASE_DURATION_MS = 30_000;
const MAX_LEASE_DURATION_MS = 600_000;
const MAX_RECOVERY_BATCH = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const PROGRESS_STAGES = [
  "target_resolution",
  "navigation",
  "capture",
  "consent",
  "deterministic_checks",
  "luna_analysis",
  "assembly",
] as const;
const PROGRESS_CODES = ["started", "completed", "partial", "unavailable", "failed"] as const;
const FAILURE_CODES = [
  "capture_failed",
  "consent_incomplete",
  "deterministic_check_failed",
  "luna_unavailable",
  "report_validation_failed",
  "persistence_failed",
  "lease_expired",
] as const;

export type PublicAuditJobStateV1 = "queued" | "running" | "complete" | "incomplete" | "failed";

export type PublicAuditJobProgressV1 = {
  stage: (typeof PROGRESS_STAGES)[number];
  code: (typeof PROGRESS_CODES)[number];
};

export type ClaimedPublicAuditJobV1 = {
  jobId: string;
  hostname: string;
  profileVersion: typeof PROFILE_VERSION;
  targetUrl: string;
  leaseToken: string;
};

export type PublicAuditJobSnapshotV1 = {
  jobId: string;
  hostname: string;
  profileVersion: typeof PROFILE_VERSION;
  state: PublicAuditJobStateV1;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  errorCode: (typeof FAILURE_CODES)[number] | null;
  progress: PublicAuditJobProgressV1 | null;
  reportId: string | null;
};

export type PublicAuditTerminalInputV1 = {
  state: "complete" | "incomplete";
  errorCode: null;
  runId: string;
  reportId: string;
} | {
  state: "failed";
  errorCode: (typeof FAILURE_CODES)[number];
  runId: string | null;
  reportId: null;
};

/** Calls only the dedicated SQL functions for the public-audit job queue. */
export class PostgresPublicAuditJobStore {
  constructor(private readonly pool: Pick<Pool, "query">) {}

  async readJob(hostname: string, jobId: string): Promise<PublicAuditJobSnapshotV1 | null> {
    const canonicalHostname = parseHostname(hostname);
    if (!isUuid(jobId)) throw new Error("invalid_public_audit_job_id");
    const result = await this.pool.query<PublicAuditJobRowV1>(
      "SELECT * FROM public.ds_read_public_audit_job($1, $2::uuid)",
      [canonicalHostname, jobId],
    );
    const row = result.rows[0];
    return row ? parseJobRow(row, canonicalHostname, jobId) : null;
  }

  async claimNext(leaseDurationMs: number): Promise<ClaimedPublicAuditJobV1 | null> {
    assertLeaseDuration(leaseDurationMs);
    const result = await this.pool.query<ClaimedPublicAuditJobRowV1>(
      "SELECT * FROM public.ds_claim_next_public_audit($1)",
      [leaseDurationMs],
    );
    const row = result.rows[0];
    if (!row) return null;
    if (!isUuid(row.job_id) || !isUuid(row.lease_token) || row.profile_version !== PROFILE_VERSION) {
      throw new Error("public_audit_claim_response_invalid");
    }
    const hostname = parseHostnameOrResponseError(row.hostname, "public_audit_claim_response_invalid");
    const targetUrl = parseTargetUrlOrResponseError(row.target_url, hostname, "public_audit_claim_response_invalid");
    return { jobId: row.job_id, hostname, profileVersion: PROFILE_VERSION, targetUrl, leaseToken: row.lease_token };
  }

  async renewLease(jobId: string, leaseToken: string, leaseDurationMs: number): Promise<boolean> {
    assertLeaseIdentity(jobId, leaseToken);
    assertLeaseDuration(leaseDurationMs);
    const result = await this.pool.query<{ ds_renew_public_audit_lease: unknown }>(
      "SELECT public.ds_renew_public_audit_lease($1, $2, $3)",
      [jobId, leaseToken, leaseDurationMs],
    );
    return parseBooleanResult(result.rows[0]?.ds_renew_public_audit_lease, "public_audit_lease_response_invalid");
  }

  async updateProgress(
    jobId: string,
    leaseToken: string,
    progress: PublicAuditJobProgressV1,
  ): Promise<boolean> {
    assertLeaseIdentity(jobId, leaseToken);
    const safeProgress = parseProgress(progress);
    const result = await this.pool.query<{ ds_update_public_audit_progress: unknown }>(
      "SELECT public.ds_update_public_audit_progress($1, $2, $3::jsonb)",
      [jobId, leaseToken, JSON.stringify(safeProgress)],
    );
    return parseBooleanResult(result.rows[0]?.ds_update_public_audit_progress, "public_audit_progress_response_invalid");
  }

  async recoverExpired(limit: number): Promise<number> {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_RECOVERY_BATCH) {
      throw new Error("invalid_public_audit_recovery_limit");
    }
    const result = await this.pool.query<{ ds_recover_expired_public_audits: unknown }>(
      "SELECT public.ds_recover_expired_public_audits($1)",
      [limit],
    );
    const recovered = result.rows[0]?.ds_recover_expired_public_audits;
    if (typeof recovered !== "number" || !Number.isSafeInteger(recovered) || recovered < 0 || recovered > limit) {
      throw new Error("public_audit_recovery_response_invalid");
    }
    return recovered;
  }

  async finish(jobId: string, leaseToken: string, terminal: PublicAuditTerminalInputV1): Promise<boolean> {
    assertLeaseIdentity(jobId, leaseToken);
    const safeTerminal = parseTerminalInput(terminal);
    const result = await this.pool.query<{ ds_finish_public_audit: unknown }>(
      "SELECT public.ds_finish_public_audit($1, $2, $3, $4, $5, $6)",
      [
        jobId,
        leaseToken,
        safeTerminal.state,
        safeTerminal.errorCode,
        safeTerminal.runId,
        safeTerminal.reportId,
      ],
    );
    return parseBooleanResult(result.rows[0]?.ds_finish_public_audit, "public_audit_finish_response_invalid");
  }
}

type PublicAuditJobRowV1 = {
  job_id: unknown;
  hostname: unknown;
  profile_version: unknown;
  state: unknown;
  queued_at: unknown;
  started_at: unknown;
  finished_at: unknown;
  public_error_code: unknown;
  progress_json: unknown;
  report_id: unknown;
};

type ClaimedPublicAuditJobRowV1 = {
  job_id: unknown;
  hostname: unknown;
  profile_version: unknown;
  target_url: unknown;
  lease_token: unknown;
};

function parseHostname(input: unknown): string {
  try {
    if (typeof input !== "string" || normalizeHostname(input) !== input) throw new Error("invalid");
    return input;
  } catch {
    throw new Error("invalid_public_audit_hostname");
  }
}

function parseHostnameOrResponseError(input: unknown, errorCode: string): string {
  try {
    return parseHostname(input);
  } catch {
    throw new Error(errorCode);
  }
}

function parseTargetUrlOrResponseError(input: unknown, hostname: string, errorCode: string): string {
  if (typeof input !== "string" || input.length === 0 || input.length > 2_048) throw new Error(errorCode);
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new Error(errorCode);
  }
  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username !== "" || url.password !== "" ||
    !isHostnameMatch(url.hostname, hostname) || url.toString() !== input
  ) {
    throw new Error(errorCode);
  }
  return input;
}

function isHostnameMatch(input: string, expected: string): boolean {
  try {
    return normalizeHostname(input) === expected;
  } catch {
    return false;
  }
}

function parseJobRow(row: PublicAuditJobRowV1, hostname: string, jobId: string): PublicAuditJobSnapshotV1 {
  try {
    const state = row.state;
    const queuedAt = parseTimestamp(row.queued_at);
    const startedAt = parseNullableTimestamp(row.started_at);
    const finishedAt = parseNullableTimestamp(row.finished_at);
    const progress = row.progress_json === null ? null : parseProgress(row.progress_json);
    const errorCode = row.public_error_code === null ? null : parseFailureCode(row.public_error_code);
    const reportId = row.report_id === null ? null : parseUuid(row.report_id);
    if (
      row.job_id !== jobId || row.hostname !== hostname || row.profile_version !== PROFILE_VERSION ||
      !isJobState(state) || !queuedAt || startedAt === undefined || finishedAt === undefined ||
      !timestampCombinationIsValid(state, startedAt, finishedAt) ||
      !errorCombinationIsValid(state, errorCode, reportId) ||
      (state === "running" ? !progress : progress !== null)
    ) {
      throw new Error("public_audit_job_row_invalid");
    }
    return {
      jobId,
      hostname,
      profileVersion: PROFILE_VERSION,
      state,
      queuedAt,
      startedAt,
      finishedAt,
      errorCode,
      progress,
      reportId,
    };
  } catch {
    throw new Error("public_audit_job_row_invalid");
  }
}

function timestampCombinationIsValid(
  state: PublicAuditJobStateV1,
  startedAt: string | null,
  finishedAt: string | null,
): boolean {
  if (state === "queued") return startedAt === null && finishedAt === null;
  if (state === "running") return startedAt !== null && finishedAt === null;
  return startedAt !== null && finishedAt !== null;
}

function errorCombinationIsValid(
  state: PublicAuditJobStateV1,
  errorCode: PublicAuditJobSnapshotV1["errorCode"],
  reportId: string | null,
): boolean {
  if (state === "failed") return errorCode !== null && reportId === null;
  if (state === "complete" || state === "incomplete") return errorCode === null && reportId !== null;
  return errorCode === null && reportId === null;
}

function parseTimestamp(input: unknown): string | null {
  try {
    const value = input instanceof Date ? input.toISOString() : input;
    if (typeof value !== "string") return null;
    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value ? value : null;
  } catch {
    return null;
  }
}

function parseNullableTimestamp(input: unknown): string | null | undefined {
  if (input === null) return null;
  return parseTimestamp(input) ?? undefined;
}

function parseProgress(input: unknown): PublicAuditJobProgressV1 {
  if (!isRecord(input) || Object.keys(input).length !== 2 ||
      !PROGRESS_STAGES.includes(input.stage as PublicAuditJobProgressV1["stage"]) ||
      !PROGRESS_CODES.includes(input.code as PublicAuditJobProgressV1["code"])) {
    throw new Error("invalid_public_audit_progress");
  }
  return {
    stage: input.stage as PublicAuditJobProgressV1["stage"],
    code: input.code as PublicAuditJobProgressV1["code"],
  };
}

function parseTerminalInput(input: PublicAuditTerminalInputV1): PublicAuditTerminalInputV1 {
  if (!isRecord(input) ||
      input.state !== "complete" && input.state !== "incomplete" && input.state !== "failed") {
    throw new Error("invalid_public_audit_terminal_state");
  }
  if (input.state === "failed") {
    if (input.reportId !== null || !FAILURE_CODES.includes(input.errorCode as (typeof FAILURE_CODES)[number]) ||
        input.runId !== null && !isUuid(input.runId)) {
      throw new Error("invalid_public_audit_terminal_state");
    }
    return {
      state: "failed",
      errorCode: input.errorCode as (typeof FAILURE_CODES)[number],
      runId: input.runId as string | null,
      reportId: null,
    };
  }
  if (input.errorCode !== null || !isUuid(input.runId) || !isUuid(input.reportId)) {
    throw new Error("invalid_public_audit_terminal_state");
  }
  return {
    state: input.state,
    errorCode: null,
    runId: input.runId,
    reportId: input.reportId,
  };
}

function assertLeaseIdentity(jobId: string, leaseToken: string): void {
  if (!isUuid(jobId) || !isUuid(leaseToken)) throw new Error("invalid_public_audit_lease_identity");
}

function assertLeaseDuration(leaseDurationMs: number): void {
  if (!Number.isSafeInteger(leaseDurationMs) || leaseDurationMs < MIN_LEASE_DURATION_MS || leaseDurationMs > MAX_LEASE_DURATION_MS) {
    throw new Error("invalid_public_audit_lease_duration");
  }
}

function parseUuid(input: unknown): string {
  if (!isUuid(input)) throw new Error("public_audit_job_row_invalid");
  return input;
}

function isUuid(input: unknown): input is string {
  return typeof input === "string" && input === input.toLowerCase() && UUID.test(input);
}

function isJobState(input: unknown): input is PublicAuditJobStateV1 {
  return input === "queued" || input === "running" || input === "complete" || input === "incomplete" || input === "failed";
}

function parseFailureCode(input: unknown): (typeof FAILURE_CODES)[number] {
  if (typeof input !== "string" || !FAILURE_CODES.includes(input as (typeof FAILURE_CODES)[number])) {
    throw new Error("public_audit_job_row_invalid");
  }
  return input as (typeof FAILURE_CODES)[number];
}

function parseBooleanResult(input: unknown, errorCode: string): boolean {
  if (typeof input !== "boolean") throw new Error(errorCode);
  return input;
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}
