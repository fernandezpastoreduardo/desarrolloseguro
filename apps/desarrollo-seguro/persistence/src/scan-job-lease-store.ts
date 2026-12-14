import type { Pool } from "pg";
import {
  SCAN_FAILURE_CODES,
  parseScanFailureDiagnostic,
  type ScanFailureCode,
  type ScanFailureDiagnostic,
  type PublicAuditProgress,
} from "@desarrolloseguro/core";
import type {
  ClaimedScanJob,
  ScanFailureDisposition,
  ScanTrigger,
} from "./scan-job-lease-contract.js";

const MAX_LEASE_DURATION_MS = 5 * 60 * 1000;
const MAX_SCAN_ATTEMPTS = 10;

export class ScanLeaseLostError extends Error {
  constructor() {
    super("scan_lease_lost");
    this.name = "ScanLeaseLostError";
  }
}

export class PostgresScanJobLeaseStore {
  constructor(private readonly pool: Pool) {}

  async updateScanProgress(
    jobId: string,
    leaseToken: string,
    progress: PublicAuditProgress,
  ): Promise<boolean> {
    const result = await this.pool.query<{ ds_update_scan_progress: boolean }>(
      "SELECT public.ds_update_scan_progress($1, $2, $3::jsonb)",
      [jobId, leaseToken, JSON.stringify(progress)],
    );
    return result.rows[0]?.ds_update_scan_progress ?? false;
  }

  async claimNextScan(
    _now: Date,
    leaseDurationMs: number,
  ): Promise<ClaimedScanJob | null> {
    if (
      !Number.isSafeInteger(leaseDurationMs) ||
      leaseDurationMs < 1 ||
      leaseDurationMs > MAX_LEASE_DURATION_MS
    ) {
      throw new Error("invalid_scan_lease_duration");
    }

    const result = await this.pool.query<{
      id: string;
      hostname: string;
      profile_version: string;
      trigger: ScanTrigger;
      attempts: number;
      lease_token: string;
      lease_until: Date;
      target_url: string | null;
    }>("SELECT * FROM ds_claim_next_scan($1)", [leaseDurationMs]);
    const job = result.rows[0];
    if (!job) return null;

    return {
      id: job.id,
      hostname: job.hostname,
      profileVersion: job.profile_version,
      trigger: job.trigger,
      attempts: job.attempts,
      leaseToken: job.lease_token,
      leaseUntil: job.lease_until,
      targetUrl: job.target_url,
    };
  }

  async recoverExpiredLeases(_now: Date, maxAttempts: number): Promise<number> {
    if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1) {
      throw new Error("invalid_scan_max_attempts");
    }

    const result = await this.pool.query<{
      ds_recover_expired_scan_leases: number;
    }>("SELECT ds_recover_expired_scan_leases($1)", [maxAttempts]);
    return result.rows[0]?.ds_recover_expired_scan_leases ?? 0;
  }

  async renewScanLease(
    jobId: string,
    leaseToken: string,
    _now: Date,
    leaseDurationMs: number,
  ): Promise<boolean> {
    if (
      !Number.isSafeInteger(leaseDurationMs) ||
      leaseDurationMs < 1 ||
      leaseDurationMs > MAX_LEASE_DURATION_MS
    ) {
      throw new Error("invalid_scan_lease_duration");
    }
    const result = await this.pool.query<{ ds_renew_scan_lease: boolean }>(
      "SELECT ds_renew_scan_lease($1, $2, $3)",
      [jobId, leaseToken, leaseDurationMs],
    );
    return result.rows[0]?.ds_renew_scan_lease ?? false;
  }

  async failScan(
    jobId: string,
    leaseToken: string,
    failureCode: ScanFailureCode,
    maxAttempts: number,
    diagnostic: ScanFailureDiagnostic | null = null,
  ): Promise<ScanFailureDisposition> {
    if (!SCAN_FAILURE_CODES.includes(failureCode)) {
      throw new Error("invalid_scan_failure_code");
    }
    if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > MAX_SCAN_ATTEMPTS) {
      throw new Error("invalid_scan_max_attempts");
    }
    let result: { rows: Array<{ ds_fail_scan: string }> };
    const safeDiagnostic = diagnostic == null ? null : parseScanFailureDiagnostic(diagnostic);
    try {
      result = await this.pool.query<{ ds_fail_scan: string }>(
        "SELECT ds_fail_scan($1, $2, $3, $4, $5::jsonb)",
        [jobId, leaseToken, failureCode, maxAttempts, safeDiagnostic ? JSON.stringify(safeDiagnostic) : null],
      );
    } catch (error) {
      if (error instanceof Error && error.message.includes("scan_lease_lost")) {
        throw new ScanLeaseLostError();
      }
      throw error;
    }
    const disposition = result.rows[0]?.ds_fail_scan;
    if (disposition !== "retrying" && disposition !== "failed") {
      throw new Error("invalid_scan_failure_disposition");
    }
    return disposition;
  }
}
