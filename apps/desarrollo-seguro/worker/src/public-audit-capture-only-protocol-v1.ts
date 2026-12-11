import { normalizeHostname } from "@desarrolloseguro/core";
import {
  validatePublicAuditCaptureSessionResultV1,
  type PublicAuditCaptureSessionResultV1,
} from "./public-audit-capture-session-facts-v1.js";

export const PUBLIC_AUDIT_CAPTURE_ONLY_PROTOCOL_VERSION_V1 = 1 as const;
export const PUBLIC_AUDIT_CAPTURE_ONLY_MAX_REQUEST_BYTES_V1 = 4 * 1024;
export const PUBLIC_AUDIT_CAPTURE_ONLY_MAX_TARGET_URL_BYTES_V1 = 2_048;
export const PUBLIC_AUDIT_CAPTURE_ONLY_MAX_DEADLINE_MS_V1 = 435_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

export type PublicAuditCaptureOnlyRequestV1 = {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_ONLY_PROTOCOL_VERSION_V1;
  kind: "public_audit_capture";
  analysisId: string;
  runId: string;
  requestId: string;
  requestedHostname: string;
  targetUrl: string;
  deadlineAt: number;
};

export type PublicAuditCaptureOnlyReadyV1 = {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_ONLY_PROTOCOL_VERSION_V1;
  kind: "ready";
  analysisId: string;
  runId: string;
  requestId: string;
  requestedHostname: string;
};

export type PublicAuditCaptureOnlyResultV1 = {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_ONLY_PROTOCOL_VERSION_V1;
  kind: "result";
  analysisId: string;
  runId: string;
  requestId: string;
  requestedHostname: string;
  captureResult: PublicAuditCaptureSessionResultV1;
};

export type PublicAuditCaptureOnlyParserOptionsV1 = {
  now?: () => number;
  maximumDurationMs?: number;
};

/** Parses the dedicated public request without accepting legacy scan-job fields. */
export function parsePublicAuditCaptureOnlyRequestV1(
  input: unknown,
  options: PublicAuditCaptureOnlyParserOptionsV1 = {},
): PublicAuditCaptureOnlyRequestV1 {
  try {
    const now = options.now ?? Date.now;
    const maximumDurationMs = parseMaximumDuration(options.maximumDurationMs);
    const nowMs = now();
    if (!isRecord(input) || !hasExactKeys(input, [
      "protocolVersion", "kind", "analysisId", "runId", "requestId", "requestedHostname", "targetUrl", "deadlineAt",
    ]) || input.protocolVersion !== PUBLIC_AUDIT_CAPTURE_ONLY_PROTOCOL_VERSION_V1 ||
        input.kind !== "public_audit_capture" || !isUuid(input.analysisId) || !isUuid(input.runId) ||
        !isUuid(input.requestId) || input.analysisId === input.runId || input.analysisId === input.requestId ||
        input.runId === input.requestId || typeof input.requestedHostname !== "string" ||
        !isCanonicalHostname(input.requestedHostname) || !isCanonicalTargetUrl(input.targetUrl, input.requestedHostname) ||
        !Number.isSafeInteger(input.deadlineAt) || !Number.isSafeInteger(nowMs) || nowMs < 0 ||
        (input.deadlineAt as number) <= nowMs ||
        !Number.isSafeInteger((input.deadlineAt as number) - nowMs) ||
        (input.deadlineAt as number) - nowMs > maximumDurationMs) {
      invalid("public_audit_capture_only_request_invalid");
    }
    return {
      protocolVersion: PUBLIC_AUDIT_CAPTURE_ONLY_PROTOCOL_VERSION_V1,
      kind: "public_audit_capture",
      analysisId: input.analysisId as string,
      runId: input.runId as string,
      requestId: input.requestId as string,
      requestedHostname: input.requestedHostname as string,
      targetUrl: input.targetUrl as string,
      deadlineAt: input.deadlineAt as number,
    };
  } catch {
    throw new Error("public_audit_capture_only_request_invalid");
  }
}

/** Validates a readiness envelope against the exact, still-live request. */
export function parsePublicAuditCaptureOnlyReadyV1(
  input: unknown,
  expectedRequestInput: unknown,
  options: PublicAuditCaptureOnlyParserOptionsV1 = {},
): PublicAuditCaptureOnlyReadyV1 {
  try {
    const expected = parsePublicAuditCaptureOnlyRequestV1(expectedRequestInput, options);
    if (!isRecord(input) || !hasExactKeys(input, [
      "protocolVersion", "kind", "analysisId", "runId", "requestId", "requestedHostname",
    ]) || input.protocolVersion !== PUBLIC_AUDIT_CAPTURE_ONLY_PROTOCOL_VERSION_V1 || input.kind !== "ready" ||
        !matchesRequest(input, expected)) {
      invalid("public_audit_capture_only_ready_invalid");
    }
    return {
      protocolVersion: PUBLIC_AUDIT_CAPTURE_ONLY_PROTOCOL_VERSION_V1,
      kind: "ready",
      analysisId: expected.analysisId,
      runId: expected.runId,
      requestId: expected.requestId,
      requestedHostname: expected.requestedHostname,
    };
  } catch {
    throw new Error("public_audit_capture_only_ready_invalid");
  }
}

/** Validates the sanitized terminal result and its nested deterministic facts. */
export function parsePublicAuditCaptureOnlyResultV1(
  input: unknown,
  expectedRequestInput: unknown,
  options: PublicAuditCaptureOnlyParserOptionsV1 = {},
): PublicAuditCaptureOnlyResultV1 {
  try {
    const expected = parsePublicAuditCaptureOnlyRequestV1(expectedRequestInput, options);
    if (!isRecord(input) || !hasExactKeys(input, [
      "protocolVersion", "kind", "analysisId", "runId", "requestId", "requestedHostname", "captureResult",
    ]) || input.protocolVersion !== PUBLIC_AUDIT_CAPTURE_ONLY_PROTOCOL_VERSION_V1 || input.kind !== "result" ||
        !matchesRequest(input, expected)) {
      invalid("public_audit_capture_only_result_invalid");
    }
    validatePublicAuditCaptureSessionResultV1(input.captureResult, {
      analysisId: expected.analysisId,
      runId: expected.runId,
      requestId: expected.requestId,
      hostname: expected.requestedHostname,
    });
    return {
      protocolVersion: PUBLIC_AUDIT_CAPTURE_ONLY_PROTOCOL_VERSION_V1,
      kind: "result",
      analysisId: expected.analysisId,
      runId: expected.runId,
      requestId: expected.requestId,
      requestedHostname: expected.requestedHostname,
      captureResult: input.captureResult,
    };
  } catch {
    throw new Error("public_audit_capture_only_result_invalid");
  }
}

function parseMaximumDuration(value: number | undefined): number {
  const maximumDurationMs = value ?? PUBLIC_AUDIT_CAPTURE_ONLY_MAX_DEADLINE_MS_V1;
  if (!Number.isSafeInteger(maximumDurationMs) || maximumDurationMs < 1 ||
      maximumDurationMs > PUBLIC_AUDIT_CAPTURE_ONLY_MAX_DEADLINE_MS_V1) {
    throw new Error("invalid_maximum_duration");
  }
  return maximumDurationMs;
}

function isCanonicalTargetUrl(value: unknown, requestedHostname: string): value is string {
  if (typeof value !== "string" || Buffer.byteLength(value, "utf8") < 1 ||
      Buffer.byteLength(value, "utf8") > PUBLIC_AUDIT_CAPTURE_ONLY_MAX_TARGET_URL_BYTES_V1) return false;
  try {
    const target = new URL(value);
    return (target.protocol === "http:" || target.protocol === "https:") &&
      target.username === "" && target.password === "" && target.search === "" && target.hash === "" &&
      isCanonicalHostname(target.hostname) && target.hostname === requestedHostname && target.href === value;
  } catch {
    return false;
  }
}

function isCanonicalHostname(value: string): boolean {
  try {
    return normalizeHostname(value) === value;
  } catch {
    return false;
  }
}

function matchesRequest(
  input: Record<string, unknown>,
  expected: PublicAuditCaptureOnlyRequestV1,
): boolean {
  return input.analysisId === expected.analysisId && input.runId === expected.runId &&
    input.requestId === expected.requestId && input.requestedHostname === expected.requestedHostname;
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return isRecord(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function invalid(code: string): never {
  throw new Error(code);
}
