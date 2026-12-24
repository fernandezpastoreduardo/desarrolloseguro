import type { Pool } from "pg";
import {
  isPublicAuditV2FailureCategory,
  normalizePublicAuditHostname,
  PUBLIC_AUDIT_V2_PROGRESS_CODES,
  PUBLIC_AUDIT_V2_PROGRESS_STAGES,
  type PublicAuditV2FailureCategory,
} from "@desarrolloseguro/core";

const PROFILE_VERSION = "public-audit-v1" as const;
const MIN_LEASE_DURATION_MS = 30_000;
const MAX_LEASE_DURATION_MS = 600_000;
const MAX_RECOVERY_BATCH = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const FAILURE_CODES = [
  "capture_failed", "consent_incomplete", "deterministic_check_failed", "luna_unavailable",
  "report_validation_failed", "persistence_failed", "lease_expired",
] as const;

export type PublicAuditJobProgressV1 = {
  stage: (typeof PUBLIC_AUDIT_V2_PROGRESS_STAGES)[number];
  code: (typeof PUBLIC_AUDIT_V2_PROGRESS_CODES)[number];
};
export type PublicAuditFailureCodeV1 = (typeof FAILURE_CODES)[number];
export type ClaimedPublicAuditJobV1 = {
  jobId: string;
  hostname: string;
  profileVersion: typeof PROFILE_VERSION;
  targetUrl: string;
  leaseToken: string;
};

/** Accesses only lease-fenced public V2 queue functions; success is published atomically by the report store. */
export class PostgresPublicAuditJobStore {
  constructor(private readonly pool: Pick<Pool, "query">) {}

  async claimNext(leaseDurationMs: number): Promise<ClaimedPublicAuditJobV1 | null> {
    assertLeaseDuration(leaseDurationMs);
    const result = await this.pool.query<ClaimedPublicAuditJobRow>(
      "SELECT * FROM public.ds_claim_next_public_audit($1)", [leaseDurationMs],
    );
    const row = result.rows[0];
    if (!row) return null;
    if (!isUuid(row.job_id) || !isUuid(row.lease_token) || row.profile_version !== PROFILE_VERSION) {
      throw new Error("public_audit_claim_response_invalid");
    }
    const hostname = parseHostnameResponse(row.hostname);
    const targetUrl = parseTargetUrlResponse(row.target_url, hostname);
    return { jobId: row.job_id, hostname, profileVersion: PROFILE_VERSION, targetUrl, leaseToken: row.lease_token };
  }

  async renewLease(jobId: string, leaseToken: string, leaseDurationMs: number): Promise<boolean> {
    assertLeaseIdentity(jobId, leaseToken);
    assertLeaseDuration(leaseDurationMs);
    const result = await this.pool.query<{ ds_renew_public_audit_lease: unknown }>(
      "SELECT public.ds_renew_public_audit_lease($1, $2, $3)", [jobId, leaseToken, leaseDurationMs],
    );
    return parseBoolean(result.rows[0]?.ds_renew_public_audit_lease, "public_audit_lease_response_invalid");
  }

  async updateProgress(jobId: string, leaseToken: string, progress: PublicAuditJobProgressV1): Promise<boolean> {
    assertLeaseIdentity(jobId, leaseToken);
    const safeProgress = parseProgress(progress);
    const result = await this.pool.query<{ ds_update_public_audit_progress: unknown }>(
      "SELECT public.ds_update_public_audit_progress($1, $2, $3::jsonb)",
      [jobId, leaseToken, JSON.stringify(safeProgress)],
    );
    return parseBoolean(result.rows[0]?.ds_update_public_audit_progress, "public_audit_progress_response_invalid");
  }

  async recoverExpired(limit: number): Promise<number> {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_RECOVERY_BATCH) {
      throw new Error("invalid_public_audit_recovery_limit");
    }
    const result = await this.pool.query<{ ds_recover_expired_public_audits: unknown }>(
      "SELECT public.ds_recover_expired_public_audits($1)", [limit],
    );
    const recovered = result.rows[0]?.ds_recover_expired_public_audits;
    if (typeof recovered !== "number" || !Number.isSafeInteger(recovered) || recovered < 0 || recovered > limit) {
      throw new Error("public_audit_recovery_response_invalid");
    }
    return recovered;
  }

  /** Cierra el trabajo como fallido con su código público y su categoría cerrada (sin detalles internos). */
  async fail(
    jobId: string, leaseToken: string, errorCode: PublicAuditFailureCodeV1, failureCategory: PublicAuditV2FailureCategory,
  ): Promise<boolean> {
    assertLeaseIdentity(jobId, leaseToken);
    if (typeof errorCode !== "string" || !FAILURE_CODES.includes(errorCode as PublicAuditFailureCodeV1)) {
      throw new Error("invalid_public_audit_failure_code");
    }
    if (!isPublicAuditV2FailureCategory(failureCategory)) {
      throw new Error("invalid_public_audit_failure_category");
    }
    const result = await this.pool.query<{ ds_fail_public_audit_with_category: unknown }>(
      "SELECT public.ds_fail_public_audit_with_category($1, $2, $3, $4)", [jobId, leaseToken, errorCode, failureCategory],
    );
    return parseBoolean(result.rows[0]?.ds_fail_public_audit_with_category, "public_audit_finish_response_invalid");
  }
}

type ClaimedPublicAuditJobRow = { job_id: unknown; hostname: unknown; profile_version: unknown; target_url: unknown; lease_token: unknown };

function parseHostnameResponse(input: unknown): string {
  if (typeof input !== "string") throw new Error("public_audit_claim_response_invalid");
  try {
    if (normalizePublicAuditHostname(input) !== input) throw new Error();
    return input;
  } catch {
    throw new Error("public_audit_claim_response_invalid");
  }
}

function parseTargetUrlResponse(input: unknown, hostname: string): string {
  if (typeof input !== "string" || input.length === 0 || input.length > 2_048) {
    throw new Error("public_audit_claim_response_invalid");
  }
  try {
    const url = new URL(input);
    if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username !== "" || url.password !== "" ||
        normalizePublicAuditHostname(url.hostname) !== hostname || url.search !== "" || url.hash !== "" || url.toString() !== input) {
      throw new Error();
    }
    return input;
  } catch {
    throw new Error("public_audit_claim_response_invalid");
  }
}

function parseProgress(input: unknown): PublicAuditJobProgressV1 {
  if (!isRecord(input) || Reflect.ownKeys(input).length !== 2 ||
      !PUBLIC_AUDIT_V2_PROGRESS_STAGES.includes(input.stage as PublicAuditJobProgressV1["stage"]) ||
      !PUBLIC_AUDIT_V2_PROGRESS_CODES.includes(input.code as PublicAuditJobProgressV1["code"])) {
    throw new Error("invalid_public_audit_progress");
  }
  return { stage: input.stage as PublicAuditJobProgressV1["stage"], code: input.code as PublicAuditJobProgressV1["code"] };
}

function assertLeaseIdentity(jobId: string, leaseToken: string): void {
  if (!isUuid(jobId) || !isUuid(leaseToken)) throw new Error("invalid_public_audit_lease_identity");
}
function assertLeaseDuration(value: number): void {
  if (!Number.isSafeInteger(value) || value < MIN_LEASE_DURATION_MS || value > MAX_LEASE_DURATION_MS) {
    throw new Error("invalid_public_audit_lease_duration");
  }
}
function isUuid(input: unknown): input is string {
  return typeof input === "string" && input === input.toLowerCase() && UUID.test(input);
}
function parseBoolean(input: unknown, code: string): boolean {
  if (typeof input !== "boolean") throw new Error(code);
  return input;
}
function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}
