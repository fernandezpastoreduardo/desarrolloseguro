import { describe, expect, it } from "vitest";
import {
  parseScanFailureDiagnostic,
  SCAN_FAILURE_DIAGNOSTIC_CODES,
  SCAN_FAILURE_DIAGNOSTIC_STAGES,
} from "./scan-failure-diagnostic.js";
import {
  getAllowedControlIds,
  PROFILE_VERSION_DOMAIN_V1,
  PROFILE_VERSION_DOMAIN_V2,
  PROFILE_VERSION_DOMAIN_V3,
  PROFILE_VERSION_DOMAIN_V4,
  PROFILE_VERSION_DOMAIN_V5,
  PROFILE_VERSION_TRANSPORT_V1,
  PROFILE_VERSION_V1,
  PROFILE_VERSION_V2,
  PROFILE_VERSION_V3,
} from "./scan-profile-contract-policy.js";

describe("parseScanFailureDiagnostic", () => {
  it("accepts bounded operational fields and probe categories", () => {
    expect(parseScanFailureDiagnostic({
      stage: "executor",
      code: "executor_application_failed",
      probeFailures: [{ operation: "http-get", code: "connection_failed" }],
      privateMessage: "discard me",
    })).toEqual({
      stage: "executor",
      code: "executor_application_failed",
      probeFailures: [{ operation: "http-get", code: "connection_failed" }],
    });
  });

  it("rejects arbitrary messages, repeated operations, and unknown categories", () => {
    expect(parseScanFailureDiagnostic({ stage: "executor", code: "secret /path" })).toBeNull();
    expect(parseScanFailureDiagnostic({ stage: "executor", code: "executor_application_failed", probeFailures: [
      { operation: "dns", code: "connection_failed" },
      { operation: "dns", code: "request_timeout" },
    ] })).toBeNull();
  });

  it("accepts exact allowlisted coordinator timeout and oversized response categories", () => {
    expect(parseScanFailureDiagnostic({
      stage: "executor",
      code: "runtime_execution_timeout",
    })).toEqual({ stage: "executor", code: "runtime_execution_timeout" });
    expect(parseScanFailureDiagnostic({
      stage: "executor",
      code: "executor_response_too_large",
    })).toEqual({ stage: "executor", code: "executor_response_too_large" });
  });

  it("preserves a safe failed-check diagnosis for a rejected probe result", () => {
    expect(parseScanFailureDiagnostic({
      stage: "result_assembly",
      code: "scan_evidence_invalid",
      checkFailure: {
        controlId: "DS-QUAL-02",
        status: "fail",
        probeErrorCode: "response_size_limit_exceeded",
      },
      privateMessage: "discard me",
    })).toEqual({
      stage: "result_assembly",
      code: "scan_evidence_invalid",
      checkFailure: {
        controlId: "DS-QUAL-02",
        status: "fail",
        probeErrorCode: "response_size_limit_exceeded",
      },
    });
  });

  it("accepts control identifiers from older and non-domain scan profiles", () => {
    expect(parseScanFailureDiagnostic({
      stage: "result_assembly",
      code: "scan_evidence_invalid",
      checkFailure: {
        controlId: "DS-TLS-01",
        status: "unknown",
        probeErrorCode: "connection_failed",
      },
    })).toEqual({
      stage: "result_assembly",
      code: "scan_evidence_invalid",
      checkFailure: {
        controlId: "DS-TLS-01",
        status: "unknown",
        probeErrorCode: "connection_failed",
      },
    });
  });

  it("keeps its safe control-id allowlist aligned with every registered profile", () => {
    const profiles = [
      PROFILE_VERSION_V1, PROFILE_VERSION_V2, PROFILE_VERSION_V3,
      PROFILE_VERSION_TRANSPORT_V1, PROFILE_VERSION_DOMAIN_V1, PROFILE_VERSION_DOMAIN_V2,
      PROFILE_VERSION_DOMAIN_V3, PROFILE_VERSION_DOMAIN_V4, PROFILE_VERSION_DOMAIN_V5,
    ] as const;
    for (const profile of profiles) {
      for (const controlId of getAllowedControlIds(profile)) {
        expect(parseScanFailureDiagnostic({
          stage: "result_assembly",
          code: "scan_evidence_invalid",
          checkFailure: { controlId, status: "unknown", probeErrorCode: "connection_failed" },
        })).not.toBeNull();
      }
    }
  });

  it("rejects unsafe check ids, probe codes, statuses, and unbounded check fields", () => {
    const base = {
      stage: "result_assembly",
      code: "scan_evidence_invalid",
      checkFailure: {
        controlId: "DS-QUAL-02",
        status: "fail",
        probeErrorCode: "response_size_limit_exceeded",
      },
    };
    expect(parseScanFailureDiagnostic({ ...base, checkFailure: { ...base.checkFailure, controlId: "private/path" } })).toBeNull();
    expect(parseScanFailureDiagnostic({ ...base, checkFailure: { ...base.checkFailure, status: "other" } })).toBeNull();
    expect(parseScanFailureDiagnostic({ ...base, checkFailure: { ...base.checkFailure, probeErrorCode: "raw response body" } })).toBeNull();
    expect(parseScanFailureDiagnostic({ ...base, checkFailure: { ...base.checkFailure, secret: "discard me" } })).toBeNull();
  });

  it.each(SCAN_FAILURE_DIAGNOSTIC_STAGES)("accepts bounded pipeline phase %s", (stage) => {
    expect(parseScanFailureDiagnostic({
      stage,
      code: "executor_application_failed",
    })).toEqual({ stage, code: "executor_application_failed" });
  });

  it.each(SCAN_FAILURE_DIAGNOSTIC_CODES)("accepts only the allowlisted failure code %s", (code) => {
    expect(parseScanFailureDiagnostic({ stage: "provider_document_catalog_record", code }))
      .toEqual({ stage: "provider_document_catalog_record", code });
  });
});
