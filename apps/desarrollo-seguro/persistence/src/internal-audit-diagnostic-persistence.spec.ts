import { describe, expect, it } from "vitest";
import {
  INTERNAL_AUDIT_DIAGNOSTIC_POLICY_VERSION,
  parsePersistedInternalAuditDiagnostic,
  toPersistedInternalAuditDiagnostic,
} from "./internal-audit-diagnostic-persistence.js";

describe("persisted internal audit diagnostic", () => {
  it("adds the persistence version outside Core's operational diagnostic", () => {
    const diagnostic = {
      status: "transport_failure" as const,
      stage: "protocol" as const,
      completedOperations: null,
      totalOperations: 7,
      transportFailureCode: "response_invalid" as const,
    };

    expect(toPersistedInternalAuditDiagnostic(diagnostic)).toEqual({
      policyVersion: INTERNAL_AUDIT_DIAGNOSTIC_POLICY_VERSION,
      ...diagnostic,
    });
  });

  it("parses only the supported version and exact Core shape", () => {
    const diagnostic = {
      policyVersion: INTERNAL_AUDIT_DIAGNOSTIC_POLICY_VERSION,
      status: "completed",
      stage: "complete",
      completedOperations: 7,
      totalOperations: 7,
      summaryStatus: "review",
    };

    expect(parsePersistedInternalAuditDiagnostic(diagnostic)).toEqual(diagnostic);
    expect(parsePersistedInternalAuditDiagnostic({ ...diagnostic, policyVersion: "future" })).toBeNull();
    expect(parsePersistedInternalAuditDiagnostic({ ...diagnostic, rawMessage: "secret" })).toBeNull();
  });

  it("preserves an unknown configured count for a disabled auditor", () => {
    const diagnostic = {
      policyVersion: INTERNAL_AUDIT_DIAGNOSTIC_POLICY_VERSION,
      status: "failed",
      stage: "configuration",
      counts: { completedOperations: 0, totalOperations: null },
      reasonCode: "internal_audit_disabled",
    };
    expect(parsePersistedInternalAuditDiagnostic(diagnostic)).toEqual(diagnostic);
  });
});
