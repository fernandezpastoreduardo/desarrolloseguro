import type { Pool } from "pg";
import type { ScanFailureDiagnostic } from "@desarrolloseguro/core";
import { describe, expect, it, vi } from "vitest";
import { PostgresScanJobLeaseStore, ScanLeaseLostError } from "./scan-job-lease-store.js";

function makeStore(rows: Record<string, unknown>[] = []) {
  const query = vi.fn().mockResolvedValue({ rows });
  return { store: new PostgresScanJobLeaseStore({ query } as unknown as Pool), query };
}

describe("PostgresScanJobLeaseStore", () => {
  it("writes serialized progress through the guarded database function", async () => {
    const { store, query } = makeStore([{ ds_update_scan_progress: true }]);
    const progress = {
      policyVersion: "public-audit-progress-v1",
      aspects: {
        ethics: "pending",
        privacy: "running",
        security: "pending",
        performance: "pending",
      },
    } as const;

    await expect(store.updateScanProgress("job-id", "lease-token", progress)).resolves.toBe(true);
    expect(query).toHaveBeenCalledWith(
      "SELECT public.ds_update_scan_progress($1, $2, $3::jsonb)",
      ["job-id", "lease-token", JSON.stringify(progress)],
    );
  });

  it("maps a claimed row and returns null when the queue is empty", async () => {
    const leaseUntil = new Date("2026-11-30T04:00:00.000Z");
    const { store, query } = makeStore([{
      id: "job-id",
      hostname: "example.net",
      profile_version: "domain-v5",
      trigger: "requested",
      attempts: 2,
      lease_token: "lease-token",
      lease_until: leaseUntil,
      target_url: "https://example.net/jobs",
    }]);

    await expect(store.claimNextScan(new Date(), 30_000)).resolves.toEqual({
      id: "job-id",
      hostname: "example.net",
      profileVersion: "domain-v5",
      trigger: "requested",
      attempts: 2,
      leaseToken: "lease-token",
      leaseUntil,
      targetUrl: "https://example.net/jobs",
    });
    expect(query).toHaveBeenCalledWith("SELECT * FROM ds_claim_next_scan($1)", [30_000]);

    const empty = makeStore();
    await expect(empty.store.claimNextScan(new Date(), 30_000)).resolves.toBeNull();
  });

  it.each([0, -1, 5 * 60 * 1000 + 1, 1.5, Number.NaN])(
    "rejects invalid claim lease duration %s before querying",
    async (duration) => {
      const { store, query } = makeStore();
      await expect(store.claimNextScan(new Date(), duration)).rejects.toThrow("invalid_scan_lease_duration");
      expect(query).not.toHaveBeenCalled();
    },
  );

  it("recovers expired leases with the supplied retry bound", async () => {
    const { store, query } = makeStore([{ ds_recover_expired_scan_leases: 3 }]);
    await expect(store.recoverExpiredLeases(new Date(), 4)).resolves.toBe(3);
    expect(query).toHaveBeenCalledWith("SELECT ds_recover_expired_scan_leases($1)", [4]);
  });

  it("rejects invalid recovery bounds before querying", async () => {
    const { store, query } = makeStore();
    await expect(store.recoverExpiredLeases(new Date(), 0)).rejects.toThrow("invalid_scan_max_attempts");
    expect(query).not.toHaveBeenCalled();
  });

  it("renews a lease through the guarded database function", async () => {
    const { store, query } = makeStore([{ ds_renew_scan_lease: true }]);
    await expect(store.renewScanLease("job-id", "lease-token", new Date(), 30_000)).resolves.toBe(true);
    expect(query).toHaveBeenCalledWith("SELECT ds_renew_scan_lease($1, $2, $3)", [
      "job-id", "lease-token", 30_000,
    ]);
  });

  it("sanitizes the diagnostic and returns the guarded failure disposition", async () => {
    const { store, query } = makeStore([{ ds_fail_scan: "retrying" }]);
    const diagnostic: ScanFailureDiagnostic = {
      stage: "executor",
      code: "executor_application_failed",
      probeFailures: [{ operation: "http-get", code: "connection_failed" }],
    };

    await expect(store.failScan("job-id", "lease-token", "executor_failed", 3, diagnostic))
      .resolves.toBe("retrying");
    expect(query).toHaveBeenCalledWith("SELECT ds_fail_scan($1, $2, $3, $4, $5::jsonb)", [
      "job-id",
      "lease-token",
      "executor_failed",
      3,
      JSON.stringify(diagnostic),
    ]);
  });

  it.each([0, 11])("rejects retry bound %s before querying", async (maxAttempts) => {
    const { store, query } = makeStore();
    await expect(store.failScan("job-id", "lease-token", "executor_failed", maxAttempts))
      .rejects.toThrow("invalid_scan_max_attempts");
    expect(query).not.toHaveBeenCalled();
  });

  it("preserves rejection of an unrecognized failure category", async () => {
    const { store, query } = makeStore();
    await expect(store.failScan(
      "job-id",
      "lease-token",
      "private_error_message" as "executor_failed",
      3,
    )).rejects.toThrow("invalid_scan_failure_code");
    expect(query).not.toHaveBeenCalled();
  });

  it("preserves the lease-lost error class for worker callers", async () => {
    const query = vi.fn().mockRejectedValue(new Error("scan_lease_lost"));
    const store = new PostgresScanJobLeaseStore({ query } as unknown as Pool);
    await expect(store.failScan("job-id", "lease-token", "executor_failed", 3))
      .rejects.toBeInstanceOf(ScanLeaseLostError);
  });

  it("rejects an invalid failure disposition from persistence", async () => {
    const { store } = makeStore([{ ds_fail_scan: "unknown" }]);
    await expect(store.failScan("job-id", "lease-token", "executor_failed", 3))
      .rejects.toThrow("invalid_scan_failure_disposition");
  });
});
