import { describe, expect, it } from "vitest";
import { publicAuditV2WaitLimits, resolvePublicAuditV2Concurrency } from "./public-audit-v2-concurrency.js";
import { RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS } from "./runtime-coordinator-timeouts.js";
import { PUBLIC_AUDIT_V2_STALL_TIMEOUT_MS } from "./public-audit-v2-stall-watch.js";

const ENV = "DS_PUBLIC_AUDIT_V2_CONCURRENCY";

describe("DS_PUBLIC_AUDIT_V2_CONCURRENCY", () => {
  it("is 1 when unset and accepts only 1 or 2", () => {
    expect(resolvePublicAuditV2Concurrency({})).toBe(1);
    expect(resolvePublicAuditV2Concurrency({ [ENV]: "1" })).toBe(1);
    expect(resolvePublicAuditV2Concurrency({ [ENV]: "2" })).toBe(2);
    for (const value of ["", "0", "3", "02", "2 ", "true"]) {
      expect(() => resolvePublicAuditV2Concurrency({ [ENV]: value })).toThrow("public_audit_v2_concurrency_invalid");
    }
  });

  it("leaves every wait limit at its default with one job", () => {
    expect(publicAuditV2WaitLimits(1)).toEqual({});
  });

  it("with two jobs, a job may wait for a whole execution of the other one", () => {
    expect(publicAuditV2WaitLimits(2)).toEqual({
      busyRetryBudgetMs: RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS,
      processorTimeoutMs: 2 * RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS,
      stallTimeoutMs: PUBLIC_AUDIT_V2_STALL_TIMEOUT_MS + RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS,
    });
  });
});
