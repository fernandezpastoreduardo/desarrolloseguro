import {
  parseInternalAuditDiagnostic,
  type InternalAuditDiagnostic,
} from "@desarrolloseguro/core";

export const INTERNAL_AUDIT_DIAGNOSTIC_POLICY_VERSION = "internal-audit-diagnostic-v1" as const;

export type PersistedInternalAuditDiagnostic = InternalAuditDiagnostic & {
  policyVersion: typeof INTERNAL_AUDIT_DIAGNOSTIC_POLICY_VERSION;
};

/** Adds the persistence contract version without widening Core's operational diagnostic. */
export function parsePersistedInternalAuditDiagnostic(
  value: unknown,
): PersistedInternalAuditDiagnostic | null {
  if (!isPlainRecord(value) || value.policyVersion !== INTERNAL_AUDIT_DIAGNOSTIC_POLICY_VERSION) {
    return null;
  }
  const diagnosticValue = Object.fromEntries(
    Object.entries(value).filter(([key]) => key !== "policyVersion"),
  );
  const diagnostic = parseInternalAuditDiagnostic(diagnosticValue);
  return diagnostic ? { policyVersion: INTERNAL_AUDIT_DIAGNOSTIC_POLICY_VERSION, ...diagnostic } : null;
}

export function toPersistedInternalAuditDiagnostic(
  value: unknown,
): PersistedInternalAuditDiagnostic | null {
  const diagnostic = parseInternalAuditDiagnostic(value);
  return diagnostic ? { policyVersion: INTERNAL_AUDIT_DIAGNOSTIC_POLICY_VERSION, ...diagnostic } : null;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype;
}
