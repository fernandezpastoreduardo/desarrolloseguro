import { describe, expect, it, vi } from "vitest";
import { runPublicAuditV2LeaseRecovery } from "./public-audit-v2-lease-recovery.js";

describe("runPublicAuditV2LeaseRecovery", () => {
  it("recovers repeatedly until aborted, surviving failures with a closed diagnostic", async () => {
    const controller = new AbortController();
    const recoverExpired = vi.fn()
      .mockRejectedValueOnce(new Error("secret detail"))
      .mockResolvedValueOnce(2)
      .mockImplementation(async () => { controller.abort(); return 0; });
    const onDiagnostic = vi.fn();

    await runPublicAuditV2LeaseRecovery({
      recoverExpired, onDiagnostic, intervalMs: 5, batchSize: 7, wait: async () => undefined,
    }, controller.signal);

    expect(recoverExpired).toHaveBeenCalledTimes(3);
    expect(recoverExpired).toHaveBeenCalledWith(7);
    expect(onDiagnostic).toHaveBeenCalledExactlyOnceWith("public_audit_v2_recovery_failed");
  });

  it("does not run when already aborted and stops waiting on abort", async () => {
    const controller = new AbortController();
    controller.abort();
    const recoverExpired = vi.fn(async () => 0);
    await runPublicAuditV2LeaseRecovery({ recoverExpired }, controller.signal);
    expect(recoverExpired).not.toHaveBeenCalled();

    const live = new AbortController();
    const run = runPublicAuditV2LeaseRecovery({ recoverExpired, intervalMs: 600_000 }, live.signal);
    await vi.waitFor(() => expect(recoverExpired).toHaveBeenCalledTimes(1));
    live.abort();
    await run;
  });

  it.each([{ intervalMs: 0 }, { batchSize: 101 }, { batchSize: 0 }])("rejects configuration %j", async (options) => {
    await expect(runPublicAuditV2LeaseRecovery({ recoverExpired: vi.fn(), ...options }, new AbortController().signal))
      .rejects.toThrow("public_audit_v2_recovery_configuration_invalid");
  });
});
