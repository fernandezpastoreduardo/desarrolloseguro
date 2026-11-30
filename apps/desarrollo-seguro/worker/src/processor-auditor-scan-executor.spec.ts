import { describe, expect, it, vi } from "vitest";
import { assessProcessorTransparency, toInternalAuditPublicSummary } from "@desarrolloseguro/core";
import { ProcessorAuditorScanExecutor } from "./processor-auditor-scan-executor.js";
import { attachScanFailureDiagnostic } from "./runtime-diagnostics.js";

describe("ProcessorAuditorScanExecutor internal diagnostics", () => {
  it("persists a typed transport diagnosis separately from the review summary", async () => {
    const diagnosticEvents: unknown[] = [];
    const auditor = {
      read: vi.fn().mockResolvedValue(assessProcessorTransparency({ status: "auditor_error" })),
      readInternalAuditResult: vi.fn().mockResolvedValue({
        kind: "transport_failure",
        requestId: "9e8a3aa8-649b-4e69-9cf6-71486b8c8807",
        code: "timeout",
      }),
    };
    const scanExecutor = new ProcessorAuditorScanExecutor(
      { execute: vi.fn().mockResolvedValue({}) } as never,
      auditor as never,
      "release-revision",
      (event) => diagnosticEvents.push(event),
    );

    const result = await scanExecutor.execute({ hostname: "grumphya.com" } as never, new AbortController().signal);

    expect(result.internalAuditSummary).toEqual(toInternalAuditPublicSummary(null));
    expect(result.internalAuditDiagnostic).toEqual({
      policyVersion: "internal-audit-diagnostic-v1",
      status: "transport_failure",
      stage: "transport",
      completedOperations: null,
      totalOperations: null,
      transportFailureCode: "timeout",
    });
    expect(diagnosticEvents).toEqual([{
      type: "internal_audit_diagnostic",
      requestId: "9e8a3aa8-649b-4e69-9cf6-71486b8c8807",
      diagnostic: {
        status: "transport_failure",
        stage: "transport",
        completedOperations: null,
        totalOperations: null,
        transportFailureCode: "timeout",
      },
    }]);
  });

  it("does not run or attach Grumphya diagnostics for another hostname", async () => {
    const auditor = {
      read: vi.fn(),
      readInternalAuditResult: vi.fn(),
    };
    const scanExecutor = new ProcessorAuditorScanExecutor(
      { execute: vi.fn().mockResolvedValue({ checks: [] }) } as never,
      auditor as never,
      "release-revision",
    );

    const result = await scanExecutor.execute({ hostname: "sample.example.net" } as never, new AbortController().signal);

    expect(auditor.readInternalAuditResult).not.toHaveBeenCalled();
    expect(result).not.toHaveProperty("internalAuditDiagnostic");
    expect(result).not.toHaveProperty("internalAuditSummary");
  });

  it("preserves runtime coordinator diagnoses through the processor auditor boundary", async () => {
    const failure = attachScanFailureDiagnostic(new Error("coordinator_unavailable"), {
      type: "runtime_diagnostic",
      stage: "executor",
      code: "runtime_coordinator_unavailable",
    });
    const scanExecutor = new ProcessorAuditorScanExecutor(
      { execute: vi.fn().mockRejectedValue(failure) } as never,
      { read: vi.fn(), readInternalAuditResult: vi.fn() } as never,
      "release-revision",
    );

    await expect(scanExecutor.execute(
      { hostname: "sample.example.net" } as never,
      new AbortController().signal,
    )).rejects.toMatchObject({
      message: "coordinator_unavailable",
      scanFailureDiagnostic: { stage: "executor", code: "runtime_coordinator_unavailable" },
    });
  });
});
