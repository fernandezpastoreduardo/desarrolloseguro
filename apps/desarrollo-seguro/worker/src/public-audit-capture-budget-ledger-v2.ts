export const PUBLIC_AUDIT_CAPTURE_BUDGET_BYTES_V2 = 16 * 1024 * 1024;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

export type PublicAuditCaptureBudgetSnapshotV2 = {
  analysisId: string;
  consumedBytes: number;
  remainingBytes: number;
};

export interface PublicAuditCaptureBudgetLedgerV2 {
  reserve(byteLength: number): PublicAuditCaptureBudgetSnapshotV2;
  snapshot(): PublicAuditCaptureBudgetSnapshotV2;
}

export class PublicAuditCaptureBudgetExceededV2 extends Error {
  readonly code = "capture_budget_exceeded";

  constructor() {
    super("capture_budget_exceeded");
    this.name = "PublicAuditCaptureBudgetExceededV2";
  }
}

/** Creates the single monotonic 16 MiB ledger to share across one analysis. */
export function createPublicAuditCaptureBudgetLedgerV2(analysisId: string): PublicAuditCaptureBudgetLedgerV2 {
  if (!UUID.test(analysisId)) throw new Error("public_audit_capture_budget_identity_invalid");

  let consumedBytes = 0;
  const snapshot = (): PublicAuditCaptureBudgetSnapshotV2 => ({
    analysisId,
    consumedBytes,
    remainingBytes: PUBLIC_AUDIT_CAPTURE_BUDGET_BYTES_V2 - consumedBytes,
  });

  return {
    reserve(byteLength: number): PublicAuditCaptureBudgetSnapshotV2 {
      if (!Number.isSafeInteger(byteLength) || byteLength < 0) {
        throw new Error("public_audit_capture_budget_reservation_invalid");
      }
      if (byteLength > PUBLIC_AUDIT_CAPTURE_BUDGET_BYTES_V2 - consumedBytes) {
        throw new PublicAuditCaptureBudgetExceededV2();
      }
      consumedBytes += byteLength;
      return snapshot();
    },
    snapshot,
  };
}
