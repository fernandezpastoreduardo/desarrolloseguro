import { SCAN_FAILURE_CODES } from "@desarrolloseguro/core";
import { describe, expect, it } from "vitest";
import {
  getFailureCode,
  getFailureDiagnostic,
  getPostExecutionFailureDiagnostic,
  getProcessingErrorCode,
} from "./scan-job-failure-diagnostics.js";

const PROCESSING_ERROR_CODES = [
  "invalid_hostname",
  "scan_check_coverage_incomplete",
  "scan_check_duplicate",
  "scan_check_invalid",
  "scan_control_not_allowlisted",
  "scan_evidence_invalid",
  "scan_lease_lost",
  "scan_profile_controls_incomplete",
  "scan_profile_not_catalogued",
  "scan_scope_not_allowlisted",
  "scan_check_payload_not_allowlisted",
  "scan_check_required_invalid",
  "scan_check_severity_not_allowlisted",
  "scan_check_summary_not_allowlisted",
  "scan_check_limitation_not_allowlisted",
  "scan_check_evidence_payload_not_allowlisted",
  "scan_check_evidence_size_exceeded",
  "scan_verdict_does_not_match_checks",
  "invalid_scan_checks",
  "invalid_scan_report",
  "scan_run_insert_failed",
] as const;

describe("scan job failure diagnostics", () => {
  it.each(PROCESSING_ERROR_CODES)("preserves the allowlisted processing code %s", (code) => {
    expect(getProcessingErrorCode(new Error(code))).toBe(code);
  });

  it.each([
    undefined,
    null,
    { message: "invalid_hostname" },
    new Error("sensitive message that is not allowlisted"),
  ])("uses the safe processing fallback for an unknown error", (error) => {
    expect(getProcessingErrorCode(error)).toBe("worker_processing_failed");
  });

  it.each(SCAN_FAILURE_CODES)("preserves the allowlisted executor failure code %s", (code) => {
    expect(getFailureCode(new Error(code))).toBe(code);
  });

  it("uses the executor failure fallback for an unknown error code", () => {
    expect(getFailureCode(new Error("private error text"))).toBe("executor_failed");
    expect(getFailureCode({ message: "executor_failed" })).toBe("executor_failed");
  });

  it("preserves a valid executor diagnostic after parsing it", () => {
    const error = Object.assign(new Error("private error text"), {
      scanFailureDiagnostic: {
        stage: "executor",
        code: "executor_application_failed",
        privateDetail: "must not escape",
      },
    });

    expect(getFailureDiagnostic(error)).toEqual({
      stage: "executor",
      code: "executor_application_failed",
    });
  });

  it.each([
    undefined,
    { scanFailureDiagnostic: { stage: "private stage", code: "private code" } },
    Object.assign(new Error("private error text"), { scanFailureDiagnostic: "private detail" }),
  ])("uses the safe executor diagnostic fallback when the diagnostic is invalid", (error) => {
    expect(getFailureDiagnostic(error)).toEqual({
      stage: "executor",
      code: "executor_application_failed",
    });
  });

  it.each([
    ["validate_result", "response_validation"],
    ["persist_success", "result_assembly"],
  ] as const)("keeps the existing %s fallback stage", (processingStage, diagnosticStage) => {
    expect(getPostExecutionFailureDiagnostic(new Error("private error text"), processingStage)).toEqual({
      stage: diagnosticStage,
      code: "executor_application_failed",
    });
  });

  it("preserves a valid post-execution diagnostic without exposing extra fields", () => {
    const error = Object.assign(new Error("private error text"), {
      scanFailureDiagnostic: {
        stage: "response_validation",
        code: "executor_response_invalid",
        privateDetail: "must not escape",
      },
    });

    expect(getPostExecutionFailureDiagnostic(error, "persist_success")).toEqual({
      stage: "response_validation",
      code: "executor_response_invalid",
    });
  });
});
