import { describe, expect, it } from "vitest";
import {
  INTERNAL_AUDIT_DIAGNOSTIC_FAILURE_CODES,
  INTERNAL_AUDIT_TRANSPORT_FAILURE_CODES,
  parseInternalAuditDiagnostic,
} from "./internal-audit-diagnostic.js";

describe("internal audit diagnostic", () => {
  it("exports closed failure code lists", () => {
    expect(INTERNAL_AUDIT_DIAGNOSTIC_FAILURE_CODES).toContain("internal_audit_disabled");
    expect(INTERNAL_AUDIT_DIAGNOSTIC_FAILURE_CODES).toContain("internal_audit_run_failed");
    expect(INTERNAL_AUDIT_TRANSPORT_FAILURE_CODES).toEqual([
      "socket_unavailable",
      "timeout",
      "cancelled",
      "response_invalid",
      "protocol_version_unsupported",
      "request_configuration_invalid",
    ]);
  });

  it.each([
    { status: "completed", stage: "complete", completedOperations: 7, totalOperations: 7, summaryStatus: "complete" },
    { status: "completed", stage: "complete", completedOperations: 2, totalOperations: 2, summaryStatus: "review" },
  ])("parses completed diagnostics: %o", (input) => {
    expect(parseInternalAuditDiagnostic(input)).toEqual(input);
  });

  it("parses runtime failures with and without an operation", () => {
    expect(parseInternalAuditDiagnostic({
      status: "failed",
      stage: "runtime",
      counts: { completedOperations: 0, totalOperations: 7 },
      reasonCode: "internal_audit_auth_failed",
      failedOperation: "infrastructure_snapshot",
    })).toEqual({
      status: "failed",
      stage: "runtime",
      counts: { completedOperations: 0, totalOperations: 7 },
      reasonCode: "internal_audit_auth_failed",
      failedOperation: "infrastructure_snapshot",
    });
    expect(parseInternalAuditDiagnostic({
      status: "failed",
      stage: "runtime",
      counts: { completedOperations: 7, totalOperations: 7 },
      reasonCode: "internal_audit_run_failed",
    })).not.toBeNull();
  });

  it("parses configuration-disabled and transport diagnostics separately", () => {
    expect(parseInternalAuditDiagnostic({
      status: "failed",
      stage: "configuration",
      counts: { completedOperations: 0, totalOperations: 7 },
      reasonCode: "internal_audit_disabled",
    })).not.toBeNull();
    expect(parseInternalAuditDiagnostic({
      status: "failed",
      stage: "configuration",
      counts: { completedOperations: 0, totalOperations: null },
      reasonCode: "internal_audit_disabled",
    })).not.toBeNull();
    expect(parseInternalAuditDiagnostic({
      status: "transport_failure",
      stage: "transport",
      completedOperations: null,
      totalOperations: null,
      transportFailureCode: "timeout",
    })).not.toBeNull();
    expect(parseInternalAuditDiagnostic({
      status: "transport_failure",
      stage: "protocol",
      completedOperations: null,
      totalOperations: null,
      transportFailureCode: "response_invalid",
    })).not.toBeNull();
  });

  it.each([
    null,
    [],
    { status: "completed", stage: "complete", completedOperations: 6, totalOperations: 7, summaryStatus: "complete" },
    { status: "completed", stage: "complete", completedOperations: 7, totalOperations: 7, summaryStatus: "review", requestId: "request-1" },
    { status: "completed", stage: "complete", completedOperations: 1.5, totalOperations: 7, summaryStatus: "review" },
    { status: "completed", stage: "complete", completedOperations: 0, totalOperations: 0, summaryStatus: "review" },
    { status: "failed", stage: "runtime", counts: { completedOperations: 0, totalOperations: 8 }, reasonCode: "internal_audit_auth_failed" },
    { status: "failed", stage: "runtime", counts: { completedOperations: 2, totalOperations: 1 }, reasonCode: "internal_audit_auth_failed" },
    { status: "failed", stage: "runtime", counts: { completedOperations: 0, totalOperations: 7 }, reasonCode: "socket_unavailable" },
    { status: "failed", stage: "runtime", counts: { completedOperations: 0, totalOperations: 7 }, reasonCode: "internal_audit_auth_failed", failedOperation: "unknown_resource" },
    { status: "failed", stage: "runtime", counts: { completedOperations: 7, totalOperations: 7 }, reasonCode: "internal_audit_auth_failed", failedOperation: "privacy_observation" },
    { status: "failed", stage: "configuration", counts: { completedOperations: 1, totalOperations: 7 }, reasonCode: "internal_audit_disabled" },
    { status: "failed", stage: "runtime", counts: { completedOperations: 0, totalOperations: null }, reasonCode: "internal_audit_run_failed" },
    { status: "failed", stage: "configuration", counts: { completedOperations: 0, totalOperations: null }, reasonCode: "internal_audit_auth_failed" },
    { status: "failed", stage: "configuration", counts: { completedOperations: 0, totalOperations: 7 }, reasonCode: "internal_audit_auth_failed" },
    { status: "failed", stage: "configuration", counts: { completedOperations: 0, totalOperations: 7 }, reasonCode: "internal_audit_disabled", failedOperation: "privacy_observation" },
    { status: "transport_failure", stage: "transport", completedOperations: 0, totalOperations: 7, transportFailureCode: "timeout" },
    { status: "transport_failure", stage: "protocol", completedOperations: null, totalOperations: 7, transportFailureCode: "timeout" },
    { status: "transport_failure", stage: "transport", completedOperations: null, totalOperations: 7, transportFailureCode: "response_invalid" },
    { status: "transport_failure", stage: "transport", completedOperations: null, totalOperations: 7, transportFailureCode: "timeout", message: "Private socket failed" },
    { status: "transport_failure", stage: "transport", completedOperations: null, totalOperations: 7, transportFailureCode: "not_in_allowlist" },
    { status: "transport_failure", stage: "transport", completedOperations: null, totalOperations: 0, transportFailureCode: "timeout" },
  ])("rejects invalid, inconsistent, or non-categorical diagnostic: %o", (input) => {
    expect(parseInternalAuditDiagnostic(input)).toBeNull();
  });
});
