import {
  normalizeHostname,
  parsePublicAuditRunV1,
  type PublicAuditRunV1,
} from "@desarrolloseguro/core";
import { parsePublicAuditConsentUiWireV1, type PublicAuditConsentUiWireV1 } from "./public-audit-consent-ui-wire-v1.js";

export const PUBLIC_AUDIT_CAPTURE_EXECUTOR_PROTOCOL_V1 = 1 as const;
export const PUBLIC_AUDIT_CAPTURE_EXECUTOR_MAX_RESPONSE_BYTES_V1 = 1024 * 1024;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const INCOMPLETE_CAUSES = new Set([
  "capture_budget_exceeded",
  "capture_cancelled",
  "capture_timeout",
  "capture_observation_incomplete",
]);
const FAILED_CAUSES = new Set([
  "capture_navigation_failed",
  "capture_protocol_failed",
  "capture_cleanup_failed",
]);

export type PublicAuditCaptureRequestV1 = {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_EXECUTOR_PROTOCOL_V1;
  requestId: string;
  hostname: string;
  targetUrl: string;
};

export type PublicAuditCaptureStatusV1 = "complete" | "incomplete" | "failed";

export type PublicAuditCaptureResponseV1 = {
  protocolVersion: typeof PUBLIC_AUDIT_CAPTURE_EXECUTOR_PROTOCOL_V1;
  requestId: string;
  hostname: string;
  captureStatus: PublicAuditCaptureStatusV1;
  causeCode: string | null;
  run: PublicAuditRunV1;
  consentUiCapture: PublicAuditConsentUiWireV1;
};

export function parsePublicAuditCaptureRequestV1(input: unknown): PublicAuditCaptureRequestV1 {
  try {
    if (!isRecord(input) || !hasExactKeys(input, ["protocolVersion", "requestId", "hostname", "targetUrl"]) ||
        input.protocolVersion !== PUBLIC_AUDIT_CAPTURE_EXECUTOR_PROTOCOL_V1 ||
        typeof input.requestId !== "string" || !UUID.test(input.requestId) ||
        typeof input.hostname !== "string" || normalizeHostname(input.hostname) !== input.hostname ||
        !isCanonicalTargetUrl(input.targetUrl, input.hostname)) {
      invalid("public_audit_capture_request_invalid");
    }
    return {
      protocolVersion: PUBLIC_AUDIT_CAPTURE_EXECUTOR_PROTOCOL_V1,
      requestId: input.requestId as string,
      hostname: input.hostname as string,
      targetUrl: input.targetUrl,
    };
  } catch {
    throw new Error("public_audit_capture_request_invalid");
  }
}

function isCanonicalTargetUrl(value: unknown, hostname: string): value is string {
  if (typeof value !== "string" || Buffer.byteLength(value, "utf8") < 1 ||
      Buffer.byteLength(value, "utf8") > 2_048) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") &&
      url.username === "" && url.password === "" && url.search === "" && url.hash === "" &&
      url.hostname === hostname && url.href === value;
  } catch {
    return false;
  }
}

export function parsePublicAuditCaptureResponseV1(
  input: unknown,
  expected: PublicAuditCaptureRequestV1,
): PublicAuditCaptureResponseV1 {
  try {
    const request = parsePublicAuditCaptureRequestV1(expected);
    if (!isRecord(input) || !hasExactKeys(input, [
      "protocolVersion", "requestId", "hostname", "captureStatus", "causeCode", "run", "consentUiCapture",
    ]) || input.protocolVersion !== PUBLIC_AUDIT_CAPTURE_EXECUTOR_PROTOCOL_V1 ||
        input.requestId !== request.requestId || input.hostname !== request.hostname ||
        !isCaptureStatus(input.captureStatus)) invalid("public_audit_capture_response_invalid");

    const run = parsePublicAuditRunV1(input.run);
    const consentUiCapture = parsePublicAuditConsentUiWireV1(input.consentUiCapture);
    if (run.runId !== request.requestId || run.hostname !== request.hostname || run.status === "complete" ||
        run.lunaModelVersion !== null || run.stages.some(({ stage, state }) =>
          (stage === "luna_analysis" || stage === "persistence") && state === "complete")) {
      invalid("public_audit_capture_response_invalid");
    }

    const captureStage = run.stages.find(({ stage }) => stage === "capture");
    const causeCode = input.causeCode;
    if (input.captureStatus === "complete") {
      if (causeCode !== null || captureStage?.state !== "complete") invalid("public_audit_capture_response_invalid");
    } else if (input.captureStatus === "incomplete") {
      if (typeof causeCode !== "string" || !INCOMPLETE_CAUSES.has(causeCode) || run.status !== "incomplete" ||
          captureStage?.state !== "incomplete" && captureStage?.state !== "skipped" &&
          run.coverage.essentialObservationStatus !== "incomplete") invalid("public_audit_capture_response_invalid");
    } else if (typeof causeCode !== "string" || !FAILED_CAUSES.has(causeCode) || run.status !== "failed" ||
        !run.stages.some(({ state }) => state === "failed")) {
      invalid("public_audit_capture_response_invalid");
    }

    return {
      protocolVersion: PUBLIC_AUDIT_CAPTURE_EXECUTOR_PROTOCOL_V1,
      requestId: request.requestId,
      hostname: request.hostname,
      captureStatus: input.captureStatus,
      causeCode: causeCode as string | null,
      run,
      consentUiCapture,
    };
  } catch {
    throw new Error("public_audit_capture_response_invalid");
  }
}

export function serializePublicAuditCaptureResponseV1(
  input: unknown,
  expected: PublicAuditCaptureRequestV1,
): string {
  const response = parsePublicAuditCaptureResponseV1(input, expected);
  const serialized = `${JSON.stringify(response)}\n`;
  if (Buffer.byteLength(serialized, "utf8") > PUBLIC_AUDIT_CAPTURE_EXECUTOR_MAX_RESPONSE_BYTES_V1) {
    throw new Error("public_audit_capture_response_too_large");
  }
  return serialized;
}

function isCaptureStatus(value: unknown): value is PublicAuditCaptureStatusV1 {
  return value === "complete" || value === "incomplete" || value === "failed";
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const keys = Object.keys(value);
  return keys.length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalid(code: string): never {
  throw new Error(code);
}
