import { describe, expect, it, vi } from "vitest";
import { createPublicAuditProcessorAdmissionV2 } from "./public-audit-processor-admission-v2.js";

const claim = {
  jobId: "123e4567-e89b-42d3-a456-426614174030", analysisId: "123e4567-e89b-42d3-a456-426614174030",
  hostname: "example.org", profileVersion: "public-audit-v1", targetUrl: "https://example.org/a?b=1",
  leaseToken: "123e4567-e89b-42d3-a456-426614174031",
} as const;
const requestId = "123e4567-e89b-42d3-a456-426614174032";

describe("public audit processor admission V2", () => {
  it("returns the exact admitted target for both branches without opening resources", async () => {
    const markCleanupRequired = vi.fn();
    const admission = createPublicAuditProcessorAdmissionV2({ now: () => 10 });

    await expect(admission.execute({ claim, requestId, signal: new AbortController().signal,
      deadlineAt: 20, markCleanupRequired })).resolves.toEqual({ requestedUrl404Context: {
      requestId, targetUrl: claim.targetUrl,
      openedTargetUrls: { reject: claim.targetUrl, accept_withdraw: claim.targetUrl },
    } });
    expect(markCleanupRequired).not.toHaveBeenCalled();
  });

  it.each([
    ["claim hostname mismatch", { ...claim, hostname: "other.example.org" }],
    ["non-canonical URL", { ...claim, targetUrl: "https://EXAMPLE.org/a?b=1" }],
    ["fragment URL", { ...claim, targetUrl: "https://example.org/a?b=1#fragment" }],
    ["private IP target", { ...claim, hostname: "127.0.0.1", targetUrl: "https://127.0.0.1/" }],
    ["reserved target", { ...claim, hostname: "service.local", targetUrl: "https://service.local/" }],
    ["unsupported scheme", { ...claim, targetUrl: "ftp://example.org/" }],
    ["HTTP initial URL", { ...claim, targetUrl: "http://example.org/" }],
    ["unsupported port", { ...claim, targetUrl: "https://example.org:8443/" }],
    ["credentials", { ...claim, targetUrl: "https://user:secret@example.org/" }],
  ])("rejects %s without leaking input", async (_label, targetClaim) => {
    const admission = createPublicAuditProcessorAdmissionV2({ now: () => 10 });
    const result = admission.execute({ claim: targetClaim, requestId, signal: new AbortController().signal,
      deadlineAt: 20, markCleanupRequired: () => {} });
    await expect(result).rejects.toEqual(new Error("public_audit_processor_admission_v2_rejected"));
  });

  it("rejects malformed claim and request identities", async () => {
    const admission = createPublicAuditProcessorAdmissionV2({ now: () => 10 });
    const signal = new AbortController().signal;
    await expect(admission.execute({ claim: { ...claim, jobId: "123e4567-e89b-42d3-a456-426614174099" },
      requestId, signal, deadlineAt: 20, markCleanupRequired: () => {} }))
      .rejects.toThrow("public_audit_processor_admission_v2_rejected");
    await expect(admission.execute({ claim, requestId: "bad", signal, deadlineAt: 20, markCleanupRequired: () => {} }))
      .rejects.toThrow("public_audit_processor_admission_v2_rejected");
  });

  it.each([
    ["jobId", { ...claim, jobId: new String(claim.jobId) }],
    ["analysisId", { ...claim, analysisId: new String(claim.analysisId) }],
    ["leaseToken", { ...claim, leaseToken: new String(claim.leaseToken) }],
  ])("rejects a non-string %s UUID", async (_field, targetClaim) => {
    const admission = createPublicAuditProcessorAdmissionV2({ now: () => 10 });
    await expect(admission.execute({ claim: targetClaim as never, requestId,
      signal: new AbortController().signal, deadlineAt: 20, markCleanupRequired: () => {} }))
      .rejects.toThrow("public_audit_processor_admission_v2_rejected");
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, 10, 9])("rejects invalid or expired deadline %s", async (deadlineAt) => {
    const admission = createPublicAuditProcessorAdmissionV2({ now: () => 10 });
    await expect(admission.execute({ claim, requestId, signal: new AbortController().signal,
      deadlineAt, markCleanupRequired: () => {} })).rejects.toThrow("public_audit_processor_admission_v2_rejected");
  });

  it("rejects cancelled and malformed signals", async () => {
    const admission = createPublicAuditProcessorAdmissionV2({ now: () => 10 });
    const controller = new AbortController();
    controller.abort();
    await expect(admission.execute({ claim, requestId, signal: controller.signal,
      deadlineAt: 20, markCleanupRequired: () => {} })).rejects.toThrow("public_audit_processor_admission_v2_rejected");
    await expect(admission.execute({ claim, requestId, signal: {} as AbortSignal,
      deadlineAt: 20, markCleanupRequired: () => {} })).rejects.toThrow("public_audit_processor_admission_v2_rejected");
  });
});
