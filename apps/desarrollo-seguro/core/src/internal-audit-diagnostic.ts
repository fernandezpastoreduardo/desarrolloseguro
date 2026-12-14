import type { InternalAuditResourceName } from "./internal-audit-runner.js";

export const INTERNAL_AUDIT_DIAGNOSTIC_FAILURE_CODES = [
  "internal_audit_resource_unavailable",
  "internal_audit_resource_invalid",
  "internal_audit_operation_not_authorized",
  "internal_audit_auth_failed",
  "internal_audit_attestation_invalid",
  "internal_audit_evidence_stale",
  "internal_audit_cancelled",
  "internal_audit_run_failed",
  "internal_audit_disabled",
] as const;

export const INTERNAL_AUDIT_TRANSPORT_FAILURE_CODES = [
  "socket_unavailable",
  "timeout",
  "cancelled",
  "response_invalid",
  "protocol_version_unsupported",
  "request_configuration_invalid",
] as const;

export type InternalAuditDiagnosticFailureCode =
  (typeof INTERNAL_AUDIT_DIAGNOSTIC_FAILURE_CODES)[number];
export type InternalAuditTransportFailureCode =
  (typeof INTERNAL_AUDIT_TRANSPORT_FAILURE_CODES)[number];

export type InternalAuditDiagnostic =
  | {
      status: "completed";
      stage: "complete";
      completedOperations: number;
      totalOperations: number;
      summaryStatus: "complete" | "review";
    }
  | {
      status: "failed";
      stage: "runtime" | "configuration";
      counts: { completedOperations: number; totalOperations: number | null };
      reasonCode: InternalAuditDiagnosticFailureCode;
      failedOperation?: InternalAuditResourceName;
    }
  | {
      status: "transport_failure";
      stage: "transport" | "protocol";
      completedOperations: null;
      totalOperations: number | null;
      transportFailureCode: InternalAuditTransportFailureCode;
    };

const INTERNAL_AUDIT_RESOURCE_NAMES = [
  "infrastructure_snapshot",
  "deployment_attestation",
  "dependency_inventory",
  "synthetic_browser_flow",
  "privacy_observation",
  "ai_observation",
  "performance_observation",
] as const satisfies readonly InternalAuditResourceName[];
const MAX_OPERATIONS = INTERNAL_AUDIT_RESOURCE_NAMES.length;
const PROTOCOL_FAILURE_CODES = ["response_invalid", "protocol_version_unsupported"] as const;

/** Parses the persistent internal-audit diagnostic without accepting free text or extra fields. */
export function parseInternalAuditDiagnostic(input: unknown): InternalAuditDiagnostic | null {
  if (!isRecord(input) || typeof input.status !== "string") return null;

  if (input.status === "completed") {
    if (
      !hasExactKeys(input, ["status", "stage", "completedOperations", "totalOperations", "summaryStatus"]) ||
      input.stage !== "complete" ||
      !isValidTotal(input.totalOperations) ||
      !isIntegerInRange(input.completedOperations, 0, input.totalOperations) ||
      input.completedOperations !== input.totalOperations ||
      (input.summaryStatus !== "complete" && input.summaryStatus !== "review")
    ) return null;
    return {
      status: "completed",
      stage: "complete",
      completedOperations: input.completedOperations,
      totalOperations: input.totalOperations,
      summaryStatus: input.summaryStatus,
    };
  }

  if (input.status === "failed") {
    const hasFailedOperation = Object.hasOwn(input, "failedOperation");
    const keys = ["status", "stage", "counts", "reasonCode", ...(hasFailedOperation ? ["failedOperation"] : [])];
    if (
      !hasExactKeys(input, keys) ||
      (input.stage !== "runtime" && input.stage !== "configuration") ||
      !isRecord(input.counts) ||
      !hasExactKeys(input.counts, ["completedOperations", "totalOperations"]) ||
      !isIntegerInRange(input.counts.completedOperations, 0, MAX_OPERATIONS) ||
      typeof input.reasonCode !== "string" ||
      !INTERNAL_AUDIT_DIAGNOSTIC_FAILURE_CODES.includes(input.reasonCode as InternalAuditDiagnosticFailureCode) ||
      hasFailedOperation && !isResourceName(input.failedOperation)
    ) return null;

    if (input.stage === "configuration") {
      if (input.reasonCode !== "internal_audit_disabled" || input.counts.completedOperations !== 0 || hasFailedOperation ||
          !(input.counts.totalOperations === null || isValidTotal(input.counts.totalOperations)) ||
          input.counts.totalOperations !== null && input.counts.completedOperations > input.counts.totalOperations) return null;
    } else {
      if (input.reasonCode === "internal_audit_disabled" || !isValidTotal(input.counts.totalOperations) ||
          input.counts.completedOperations > input.counts.totalOperations) return null;
      if (hasFailedOperation && input.counts.completedOperations >= input.counts.totalOperations) return null;
    }

    return {
      status: "failed",
      stage: input.stage,
      counts: {
        completedOperations: input.counts.completedOperations,
        totalOperations: input.counts.totalOperations as number | null,
      },
      reasonCode: input.reasonCode as InternalAuditDiagnosticFailureCode,
      ...(hasFailedOperation ? { failedOperation: input.failedOperation as InternalAuditResourceName } : {}),
    };
  }

  if (input.status === "transport_failure") {
    if (
      !hasExactKeys(input, ["status", "stage", "completedOperations", "totalOperations", "transportFailureCode"]) ||
      (input.stage !== "transport" && input.stage !== "protocol") ||
      input.completedOperations !== null ||
      !(input.totalOperations === null || isValidTotal(input.totalOperations)) ||
      typeof input.transportFailureCode !== "string" ||
      !INTERNAL_AUDIT_TRANSPORT_FAILURE_CODES.includes(input.transportFailureCode as InternalAuditTransportFailureCode)
    ) return null;
    const protocolFailure = PROTOCOL_FAILURE_CODES.includes(input.transportFailureCode as (typeof PROTOCOL_FAILURE_CODES)[number]);
    if ((input.stage === "protocol") !== protocolFailure) return null;
    return {
      status: "transport_failure",
      stage: input.stage,
      completedOperations: null,
      totalOperations: input.totalOperations,
      transportFailureCode: input.transportFailureCode as InternalAuditTransportFailureCode,
    };
  }

  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const compareKeys = (left: string, right: string) => left.localeCompare(right);
  const actual = Object.keys(value).sort(compareKeys);
  const expected = [...keys].sort(compareKeys);
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}

function isValidTotal(value: unknown): value is number {
  return isIntegerInRange(value, 1, MAX_OPERATIONS);
}

function isIntegerInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
}

function isResourceName(value: unknown): value is InternalAuditResourceName {
  return typeof value === "string" && INTERNAL_AUDIT_RESOURCE_NAMES.includes(value as InternalAuditResourceName);
}
