import { waitForDelay } from "./worker-runtime.js";

export type PublicAuditV2LeaseRecoveryDependencies = {
  recoverExpired(limit: number): Promise<number>;
  intervalMs?: number;
  batchSize?: number;
  wait?: (delayMs: number, signal: AbortSignal) => Promise<void>;
  onDiagnostic?: (code: "public_audit_v2_recovery_failed") => void;
};

const DEFAULT_INTERVAL_MS = 30_000;
const DEFAULT_BATCH_SIZE = 20;

/** Periodically returns expired leases to the queue; never throws after startup validation. */
export async function runPublicAuditV2LeaseRecovery(
  dependencies: PublicAuditV2LeaseRecoveryDependencies,
  signal: AbortSignal,
): Promise<void> {
  const intervalMs = dependencies.intervalMs ?? DEFAULT_INTERVAL_MS;
  const batchSize = dependencies.batchSize ?? DEFAULT_BATCH_SIZE;
  if (!Number.isSafeInteger(intervalMs) || intervalMs < 1 || intervalMs > 600_000 ||
      !Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 100) {
    throw new Error("public_audit_v2_recovery_configuration_invalid");
  }
  const wait = dependencies.wait ?? waitForDelay;
  while (!signal.aborted) {
    try {
      await dependencies.recoverExpired(batchSize);
    } catch {
      dependencies.onDiagnostic?.("public_audit_v2_recovery_failed");
    }
    if (!signal.aborted) await wait(intervalMs, signal);
  }
}
