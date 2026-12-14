import { describe, expect, it, vi } from "vitest";
import type { ScanJobTelemetryEvent } from "./scan-job-processor.js";
import { createJsonLineScanJobTelemetry } from "./scan-job-telemetry.js";

describe("createJsonLineScanJobTelemetry", () => {
  it("writes to stdout when no writer is provided", () => {
    const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    try {
      createJsonLineScanJobTelemetry()({
        type: "scan_job_outcome",
        outcome: "idle",
        durationMs: 0,
      });

      expect(write).toHaveBeenCalledExactlyOnceWith(
        '{"type":"scan_job_outcome","outcome":"idle","durationMs":0}\n',
      );
    } finally {
      write.mockRestore();
    }
  });

  it("writes only the fixed outcome and duration fields as one JSON line", () => {
    const write = vi.fn();
    const telemetry = createJsonLineScanJobTelemetry(write);
    const event = {
      type: "scan_job_outcome",
      outcome: "completed",
      durationMs: 17,
      hostname: "private.example.net",
      jobId: "private-job-id",
    } as ScanJobTelemetryEvent;

    telemetry(event);

    expect(write).toHaveBeenCalledExactlyOnceWith(
      '{"type":"scan_job_outcome","outcome":"completed","durationMs":17}\n',
    );
    expect(write.mock.calls[0]?.[0]).not.toContain("private.example.net");
    expect(write.mock.calls[0]?.[0]).not.toContain("private-job-id");
  });

  it("writes a safe processing error category without private context", () => {
    const write = vi.fn();
    const telemetry = createJsonLineScanJobTelemetry(write);

    telemetry({
      type: "scan_job_error",
      code: "scan_check_payload_not_allowlisted",
      stage: "validate_result",
      durationMs: 23,
    });

    expect(write).toHaveBeenCalledExactlyOnceWith(
      '{"type":"scan_job_error","code":"scan_check_payload_not_allowlisted","stage":"validate_result","durationMs":23}\n',
    );
  });

  it("includes bounded exception details and scan context in internal worker logs", () => {
    const write = vi.fn();
    createJsonLineScanJobTelemetry(write)({
      type: "scan_job_error",
      code: "scan_evidence_invalid",
      stage: "persist_success",
      exception: {
        name: "Error",
        message: "scan_evidence_invalid at DS-HDR-01",
        stack: "Error: scan_evidence_invalid at DS-HDR-01\n    at persistReport (writer.js:42:7)",
      },
      hostname: "public.example.net",
      profileVersion: "domain-v5",
      jobId: "d1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1",
      durationMs: 19,
    });

    const line = write.mock.calls[0]?.[0];
    expect(typeof line).toBe("string");
    expect(JSON.parse(line as string)).toMatchObject({
      type: "scan_job_error",
      exception: {
        name: "Error",
        message: "scan_evidence_invalid at DS-HDR-01",
        stack: "Error: scan_evidence_invalid at DS-HDR-01\n    at persistReport (writer.js:42:7)",
      },
      hostname: "public.example.net",
      profileVersion: "domain-v5",
      jobId: "d1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1",
    });
  });

  it("writes the allowlisted executor diagnostic for retrying and terminal failures", () => {
    const write = vi.fn();
    const telemetry = createJsonLineScanJobTelemetry(write);
    for (const outcome of ["retrying", "failed"] as const) {
      telemetry({
        type: "scan_job_failure",
        outcome,
        failureCode: "executor_failed",
        failureDiagnostic: { stage: "service_comparison", code: "executor_application_failed" },
        durationMs: 31,
      });
    }

    expect(write.mock.calls.map(([line]) => line)).toEqual([
      '{"type":"scan_job_failure","outcome":"retrying","failureCode":"executor_failed","failureDiagnostic":{"stage":"service_comparison","code":"executor_application_failed"},"durationMs":31}\n',
      '{"type":"scan_job_failure","outcome":"failed","failureCode":"executor_failed","failureDiagnostic":{"stage":"service_comparison","code":"executor_application_failed"},"durationMs":31}\n',
    ]);
  });

  it.each([
    "scan_check_required_invalid",
    "scan_check_severity_not_allowlisted",
    "scan_check_summary_not_allowlisted",
    "scan_check_limitation_not_allowlisted",
    "scan_check_evidence_payload_not_allowlisted",
    "scan_check_evidence_size_exceeded",
  ] as const)("writes the bounded payload validation category %s", (code) => {
    const write = vi.fn();
    createJsonLineScanJobTelemetry(write)({
      type: "scan_job_error",
      code,
      stage: "persist_success",
      durationMs: 11,
    });

    expect(write).toHaveBeenCalledExactlyOnceWith(
      `{"type":"scan_job_error","code":"${code}","stage":"persist_success","durationMs":11}\n`,
    );
  });

  it.each([
    ["unexpected event type", { type: "scan_job_private", outcome: "completed", durationMs: 3 }],
    ["unknown outcome", { outcome: "other", durationMs: 3 }],
    ["negative duration", { outcome: "completed", durationMs: -1 }],
    ["fractional duration", { outcome: "completed", durationMs: 1.5 }],
    ["unsafe duration", { outcome: "completed", durationMs: Number.MAX_SAFE_INTEGER + 1 }],
    ["non-finite duration", { outcome: "completed", durationMs: Number.NaN }],
    ["unknown error code", { code: "private_error" }],
    ["malformed internal exception", { type: "scan_job_error", code: "scan_evidence_invalid", stage: "persist_success", exception: { name: "Error", message: "detail", stack: 3 } }],
    ["unknown failure stage", { type: "scan_job_failure", outcome: "failed", failureCode: "executor_failed", failureDiagnostic: { stage: "private", code: "executor_application_failed" } }],
  ])("drops events with %s", (_label, event) => {
    const write = vi.fn();
    const telemetry = createJsonLineScanJobTelemetry(write);

    telemetry({ type: "scan_job_outcome", ...event } as ScanJobTelemetryEvent);

    expect(write).not.toHaveBeenCalled();
  });
});
