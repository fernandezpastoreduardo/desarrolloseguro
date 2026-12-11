import { describe, expect, it } from "vitest";
import {
  createPublicAuditCaptureBudgetLedgerV2,
  PUBLIC_AUDIT_CAPTURE_BUDGET_BYTES_V2,
  PublicAuditCaptureBudgetExceededV2,
} from "./public-audit-capture-budget-ledger-v2.js";

const ANALYSIS_ID = "123e4567-e89b-42d3-a456-426614174030";

describe("public audit capture budget ledger v2", () => {
  it("accepts exactly 16 MiB and rejects the next byte without consuming it", () => {
    const ledger = createPublicAuditCaptureBudgetLedgerV2(ANALYSIS_ID);

    expect(ledger.reserve(PUBLIC_AUDIT_CAPTURE_BUDGET_BYTES_V2)).toEqual({
      analysisId: ANALYSIS_ID,
      consumedBytes: PUBLIC_AUDIT_CAPTURE_BUDGET_BYTES_V2,
      remainingBytes: 0,
    });
    expect(() => ledger.reserve(1)).toThrow(PublicAuditCaptureBudgetExceededV2);
    expect(ledger.snapshot().consumedBytes).toBe(PUBLIC_AUDIT_CAPTURE_BUDGET_BYTES_V2);
  });

  it("shares one monotonic total across arbitrary branches, checkpoints, and retries", () => {
    const ledger = createPublicAuditCaptureBudgetLedgerV2(ANALYSIS_ID);

    ledger.reserve(5_000_000);
    ledger.reserve(4_000_000);
    ledger.reserve(7_777_216);

    expect(ledger.snapshot()).toEqual({
      analysisId: ANALYSIS_ID,
      consumedBytes: PUBLIC_AUDIT_CAPTURE_BUDGET_BYTES_V2,
      remainingBytes: 0,
    });
    expect(() => ledger.reserve(1)).toThrow("capture_budget_exceeded");
  });

  it("allows zero-byte observations but rejects negative, fractional, unsafe, or overflowing reservations", () => {
    const ledger = createPublicAuditCaptureBudgetLedgerV2(ANALYSIS_ID);

    expect(ledger.reserve(0).consumedBytes).toBe(0);
    for (const invalid of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, Number.POSITIVE_INFINITY, Number.NaN]) {
      expect(() => ledger.reserve(invalid)).toThrow("public_audit_capture_budget_reservation_invalid");
    }
    expect(ledger.snapshot().consumedBytes).toBe(0);
  });

  it("rejects malformed analysis identities", () => {
    expect(() => createPublicAuditCaptureBudgetLedgerV2("not-a-uuid"))
      .toThrow("public_audit_capture_budget_identity_invalid");
  });

  it("does not expose reset or release operations", () => {
    const ledger = createPublicAuditCaptureBudgetLedgerV2(ANALYSIS_ID);

    expect("reset" in ledger).toBe(false);
    expect("release" in ledger).toBe(false);
  });
});
