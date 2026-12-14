import {
  INTERNAL_AUDIT_FAILURE_CODES,
  INTERNAL_AUDIT_RESOURCE_NAMES,
  parseInternalAuditPublicSummary,
  type InternalAuditPublicSummary,
  type InternalAuditResourceName,
} from "@desarrolloseguro/core";

export const PROCESSOR_AUDITOR_INTERNAL_AUDIT_PROTOCOL_VERSION = 2;
export const PROCESSOR_AUDITOR_INTERNAL_AUDIT_FAILURE_CODES = [
  ...INTERNAL_AUDIT_FAILURE_CODES,
  "internal_audit_disabled",
] as const;
export type ProcessorAuditorInternalAuditFailureCode =
  (typeof PROCESSOR_AUDITOR_INTERNAL_AUDIT_FAILURE_CODES)[number];

export type ProcessorAuditorInternalAuditOutcome =
  | {
    outcome: "completed";
    completedOperations: number;
    totalOperations: number;
    summary: InternalAuditPublicSummary;
  }
  | {
    outcome: "failed";
    completedOperations: number;
    totalOperations: number | null;
    reasonCode: ProcessorAuditorInternalAuditFailureCode;
    failedOperation?: InternalAuditResourceName;
  };

export type ProcessorAuditorInternalAuditResponse = {
  protocolVersion: typeof PROCESSOR_AUDITOR_INTERNAL_AUDIT_PROTOCOL_VERSION;
  requestId: string;
} & ProcessorAuditorInternalAuditOutcome;

export type ProcessorAuditorInternalAuditResponseError =
  | "response_invalid"
  | "protocol_version_unsupported";

/** Strict parser for the private socket response; never accepts execution text or evidence. */
export function parseProcessorAuditorInternalAuditResponse(
  input: unknown,
  expectedRequestId: string,
): { response: ProcessorAuditorInternalAuditResponse } | { error: ProcessorAuditorInternalAuditResponseError } {
  if (!isRecord(input)) return { error: "response_invalid" };
  if (input.protocolVersion !== PROCESSOR_AUDITOR_INTERNAL_AUDIT_PROTOCOL_VERSION) {
    return { error: "protocol_version_unsupported" };
  }
  if (input.requestId !== expectedRequestId || typeof input.requestId !== "string") {
    return { error: "response_invalid" };
  }
  if (!isCount(input.completedOperations) ||
      !(input.totalOperations === null || isCount(input.totalOperations) && input.totalOperations >= 1 &&
        input.totalOperations <= INTERNAL_AUDIT_RESOURCE_NAMES.length) ||
      input.totalOperations !== null && input.completedOperations > input.totalOperations) {
    return { error: "response_invalid" };
  }
  const totalOperations = input.totalOperations;
  if (input.outcome === "completed") {
    if (!hasExactKeys(input, ["protocolVersion", "requestId", "outcome", "completedOperations", "totalOperations", "summary"]) ||
        input.completedOperations !== totalOperations) return { error: "response_invalid" };
    const summary = parseInternalAuditPublicSummary(input.summary);
    if (!summary) return { error: "response_invalid" };
    return {
      response: {
        protocolVersion: PROCESSOR_AUDITOR_INTERNAL_AUDIT_PROTOCOL_VERSION,
        requestId: expectedRequestId,
        outcome: "completed",
        completedOperations: totalOperations,
        totalOperations,
        summary,
      },
    };
  }
  if (input.outcome === "failed") {
    const allowed = ["protocolVersion", "requestId", "outcome", "completedOperations", "totalOperations", "reasonCode", "failedOperation"];
    if (!hasOnlyKeys(input, allowed) ||
        !hasKeys(input, ["protocolVersion", "requestId", "outcome", "completedOperations", "totalOperations", "reasonCode"]) ||
        typeof input.reasonCode !== "string" ||
        !PROCESSOR_AUDITOR_INTERNAL_AUDIT_FAILURE_CODES.includes(input.reasonCode as ProcessorAuditorInternalAuditFailureCode)) {
      return { error: "response_invalid" };
    }
    if (input.totalOperations === null &&
        (input.reasonCode !== "internal_audit_disabled" || input.completedOperations !== 0 || input.failedOperation !== undefined)) {
      return { error: "response_invalid" };
    }
    if (input.failedOperation !== undefined &&
        (typeof input.failedOperation !== "string" ||
          !INTERNAL_AUDIT_RESOURCE_NAMES.includes(input.failedOperation as InternalAuditResourceName) ||
          totalOperations === null || input.completedOperations >= totalOperations)) {
      return { error: "response_invalid" };
    }
    return {
      response: {
        protocolVersion: PROCESSOR_AUDITOR_INTERNAL_AUDIT_PROTOCOL_VERSION,
        requestId: expectedRequestId,
        outcome: "failed",
        completedOperations: input.completedOperations,
        totalOperations,
        reasonCode: input.reasonCode as ProcessorAuditorInternalAuditFailureCode,
        ...(input.failedOperation === undefined ? {} : { failedOperation: input.failedOperation as InternalAuditResourceName }),
      },
    };
  }
  return { error: "response_invalid" };
}

function isCount(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return hasOnlyKeys(value, keys) && keys.every((key) => Object.hasOwn(value, key));
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function hasKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return keys.every((key) => Object.hasOwn(value, key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
