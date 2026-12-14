import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { PostgresScanReportWriter } from "./scan-report-writer.js";
import { ScanLeaseLostError } from "./scan-job-lease-store.js";
import type { ScanRunInput } from "./scan-store.js";

const VALID_REPORT: ScanRunInput = {
  jobId: "job-id",
  leaseToken: "lease-token",
  hostname: "example.com",
  profileVersion: "controls-v1",
  scannerVersion: "scanner-v1",
  startedAt: new Date("2026-11-02T10:00:00.000Z"),
  completedAt: new Date("2026-11-02T10:01:00.000Z"),
  verdict: "pass",
  scope: ["/"],
  checks: [{
    controlId: "DS-HTTP-01",
    status: "pass",
    required: true,
    severity: "high",
    observedAt: new Date("2026-11-02T10:01:00.000Z"),
    targetPath: "/",
    method: "HEAD",
    summary: "Respuesta recibida.",
    limitation: "Prueba de unidad.",
    evidence: { statusCode: 200, redirectedToHttps: true, finalScheme: "https" },
  }],
  metrics: { requestsCount: 1, bytesCount: 0, durationMs: 1, pagesCount: 1 },
};

describe("PostgresScanReportWriter", () => {
  it("calls the atomic completion function with the established parameter order", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ ds_complete_scan: "run-id" }] });
    const writer = new PostgresScanReportWriter({ query } as unknown as Pool);

    await expect(writer.completeScan(VALID_REPORT)).resolves.toBe("run-id");
    expect(query).toHaveBeenCalledOnce();
    const [sql, values] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("SELECT ds_complete_scan_with_provider_catalog(");
    expect(values).toHaveLength(18);
    expect(values.slice(0, 6)).toEqual([
      "job-id",
      "lease-token",
      VALID_REPORT.completedAt,
      "scanner-v1",
      VALID_REPORT.startedAt,
      "pass",
    ]);
    expect(JSON.parse(values[6] as string)).toEqual(["/"]);
    expect(JSON.parse(values[7] as string)).toHaveLength(1);
    expect(JSON.parse(values[8] as string)).toEqual(VALID_REPORT.metrics);
    expect(values.slice(10)).toEqual([null, null, null, null, "[]", null, null, null]);
  });

  it("validates the verdict before any database write", async () => {
    const query = vi.fn();
    const writer = new PostgresScanReportWriter({ query } as unknown as Pool);

    await expect(writer.completeScan({ ...VALID_REPORT, verdict: "fail" }))
      .rejects.toThrow("scan_verdict_does_not_match_checks");
    expect(query).not.toHaveBeenCalled();
  });

  it("persists only versioned operational diagnostics for Grumphya", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ ds_complete_scan: "run-id" }] });
    const writer = new PostgresScanReportWriter({ query } as unknown as Pool);
    const internalAuditDiagnostic = {
      status: "failed" as const,
      stage: "runtime" as const,
      counts: { completedOperations: 2, totalOperations: 7 },
      reasonCode: "internal_audit_resource_unavailable" as const,
      failedOperation: "dependency_inventory" as const,
    };

    await writer.completeScan({ ...VALID_REPORT, hostname: "grumphya.com", internalAuditDiagnostic });
    const [, values] = query.mock.calls[0] as [string, unknown[]];
    expect(JSON.parse(values[17] as string)).toEqual({
      policyVersion: "internal-audit-diagnostic-v1",
      ...internalAuditDiagnostic,
    });
  });

  it("rejects diagnostics for non-Grumphya hosts before any database write", async () => {
    const query = vi.fn();
    const writer = new PostgresScanReportWriter({ query } as unknown as Pool);
    const internalAuditDiagnostic = {
      status: "completed" as const,
      stage: "complete" as const,
      completedOperations: 7,
      totalOperations: 7,
      summaryStatus: "complete" as const,
    };

    await expect(writer.completeScan({ ...VALID_REPORT, internalAuditDiagnostic }))
      .rejects.toThrow("invalid_internal_audit_diagnostic");
    expect(query).not.toHaveBeenCalled();
  });

  it("preserves lease loss as the worker-facing error type", async () => {
    const query = vi.fn().mockRejectedValue(new Error("scan_lease_lost"));
    const writer = new PostgresScanReportWriter({ query } as unknown as Pool);

    await expect(writer.completeScan(VALID_REPORT)).rejects.toBeInstanceOf(ScanLeaseLostError);
  });

  it("attaches bounded SQL check details without propagating raw exception detail", async () => {
    const query = vi.fn().mockRejectedValue(Object.assign(new Error("scan_evidence_invalid"), {
      detail: JSON.stringify({
        diagnosticKind: "probe_error_rejected",
        controlId: "DS-QUAL-02",
        status: "fail",
        probeErrorCode: "response_size_limit_exceeded",
        responseBody: "must not survive",
      }),
    }));
    const writer = new PostgresScanReportWriter({ query } as unknown as Pool);

    const error = await writer.completeScan(VALID_REPORT).catch((value: unknown) => value);
    expect(error).toMatchObject({
      message: "scan_evidence_invalid",
      scanFailureDiagnostic: {
        stage: "result_assembly",
        code: "scan_evidence_invalid",
        checkFailure: {
          controlId: "DS-QUAL-02",
          status: "fail",
          probeErrorCode: "response_size_limit_exceeded",
        },
      },
    });
    expect(JSON.stringify(error)).not.toContain("must not survive");
  });

  it("fails explicitly when PostgreSQL returns no run identifier", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{}] });
    const writer = new PostgresScanReportWriter({ query } as unknown as Pool);

    await expect(writer.completeScan(VALID_REPORT)).rejects.toThrow("scan_run_insert_failed");
  });
});
