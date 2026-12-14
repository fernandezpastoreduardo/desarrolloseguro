import { parsePublicAuditRunV1, type PublicAuditSourceRegistryV1 } from "@desarrolloseguro/core";
import { buildPublicAuditLunaSourceContextV1 } from "./public-audit-luna-source-context-v1.js";
import type { PublicAuditLunaRecheckResultV1 } from "./public-audit-luna-recheck-tool-v1.js";
import type { PinnedTransportErrorCode } from "./pinned-transport-error.js";
import { MAX_TRANSPORT_BYTES_PER_SCAN, MAX_TRANSPORT_REQUESTS_PER_SCAN } from "./transport-v1-executor-protocol.js";

export const PUBLIC_AUDIT_LUNA_RECHECK_CONTEXT_VERSION = "public-audit-luna-recheck-context-v1" as const;

const CONTROL_IDS = ["DS-DNS-01", "DS-TLS-01", "DS-TLS-02", "DS-HTTP-01", "DS-HDR-01"] as const;
const PHASES = ["before_consent", "rejected", "accepted", "withdrawn"] as const;
const TRANSPORT_ERRORS: readonly PinnedTransportErrorCode[] = [
  "dns_resolution_failed", "connection_failed", "broker_failed", "request_aborted", "request_timeout",
  "response_size_limit_exceeded", "https_request_failed", "http_request_failed", "invalid_http_response",
  "redirect_limit_exceeded", "redirect_origin_not_allowlisted", "redirect_path_not_allowlisted",
  "tls_certificate_invalid", "tls_handshake_failed", "transport_failed",
];

export type PublicAuditLunaRecheckContextV1 = {
  policyVersion: "public-audit-luna-source-context-v1";
  input: ReturnType<typeof buildPublicAuditLunaSourceContextV1>["input"];
  sources: ReturnType<typeof buildPublicAuditLunaSourceContextV1>["sources"];
  recheck: {
    policyVersion: typeof PUBLIC_AUDIT_LUNA_RECHECK_CONTEXT_VERSION;
    result: PublicAuditLunaRecheckResultV1;
  };
};

/** Adds one validated deterministic result alongside, never inside, the original run projection. */
export function buildPublicAuditLunaRecheckContextV1(
  runInput: unknown,
  registry: PublicAuditSourceRegistryV1,
  recheckInput: unknown,
): PublicAuditLunaRecheckContextV1 {
  try {
    const base = buildPublicAuditLunaSourceContextV1(runInput, registry);
    const run = parsePublicAuditRunV1(runInput);
    return {
      ...base,
      recheck: {
        policyVersion: PUBLIC_AUDIT_LUNA_RECHECK_CONTEXT_VERSION,
        result: projectRecheck(recheckInput, run),
      },
    };
  } catch {
    throw new Error("public_audit_luna_recheck_context_invalid");
  }
}

function projectRecheck(input: unknown, run: ReturnType<typeof parsePublicAuditRunV1>): PublicAuditLunaRecheckResultV1 {
  if (!isRecord(input) || typeof input.status !== "string") invalid();
  if (input.status === "no_request" || input.status === "unsupported_request" || input.status === "cancelled") {
    if (Object.keys(input).length !== 1) invalid();
    return { status: input.status };
  }
  if (!isOneOf(CONTROL_IDS, input.controlId) || typeof input.hostname !== "string" ||
      !observedHostnames(run).has(input.hostname) || !isOneOf(PHASES, input.phase)) invalid();
  if (input.status === "unavailable") {
    if (!hasExactKeys(input, ["status", "controlId", "hostname", "phase", "causeCode"]) ||
        typeof input.causeCode !== "string" || !isUnavailableCause(input.causeCode)) invalid();
    return {
      status: "unavailable", controlId: input.controlId, hostname: input.hostname,
      phase: input.phase, causeCode: input.causeCode,
    };
  }
  if (input.status !== "rechecked" || !hasExactKeys(input, [
    "status", "controlId", "hostname", "phase", "evidence", "requestsCount", "bytesCount", "causeCode",
  ]) || !isRecord(input.evidence) || !isCount(input.requestsCount, MAX_TRANSPORT_REQUESTS_PER_SCAN) ||
      !isCount(input.bytesCount, MAX_TRANSPORT_BYTES_PER_SCAN) ||
      input.causeCode !== null && (typeof input.causeCode !== "string" || !TRANSPORT_ERRORS.includes(input.causeCode as PinnedTransportErrorCode))) invalid();
  const evidence = projectEvidence(input.controlId, input.evidence);
  if (Object.keys(evidence).length !== Object.keys(input.evidence).length) invalid();
  return {
    status: "rechecked", controlId: input.controlId, hostname: input.hostname, phase: input.phase,
    evidence, requestsCount: input.requestsCount, bytesCount: input.bytesCount,
    causeCode: input.causeCode as PinnedTransportErrorCode | null,
  };
}

function projectEvidence(controlId: (typeof CONTROL_IDS)[number], evidence: Record<string, unknown>): Record<string, boolean | number | string> {
  const allowed = evidenceFields(controlId);
  const result: Record<string, boolean | number | string> = {};
  for (const [key, value] of Object.entries(evidence)) {
    if (!allowed.has(key) || !isEvidenceValue(controlId, key, value)) invalid();
    result[key] = value;
  }
  return result;
}

function evidenceFields(controlId: (typeof CONTROL_IDS)[number]): ReadonlySet<string> {
  switch (controlId) {
    case "DS-DNS-01": return new Set(["addressClass", "aRecordCount", "aaaaRecordCount"]);
    case "DS-TLS-01": return new Set(["certificateValid", "hostnameMatches", "protocol"]);
    case "DS-TLS-02": return new Set(["tls10Accepted", "tls11Accepted", "tls12Accepted", "tls13Accepted", "tls10ProbeError", "tls11ProbeError", "tls12ProbeError", "tls13ProbeError"]);
    case "DS-HTTP-01": return new Set(["statusCode", "redirectedToHttps", "finalScheme"]);
    case "DS-HDR-01": return new Set(["finalScheme", "hsts", "nosniff", "frameProtection", "referrerPolicy", "csp"]);
  }
}

function isEvidenceValue(controlId: (typeof CONTROL_IDS)[number], key: string, value: unknown): value is boolean | number | string {
  if (["certificateValid", "hostnameMatches", "redirectedToHttps", "hsts", "nosniff", "frameProtection", "referrerPolicy", "csp", "tls10Accepted", "tls11Accepted", "tls12Accepted", "tls13Accepted"].includes(key)) return typeof value === "boolean";
  if (key === "aRecordCount" || key === "aaaaRecordCount") return isCount(value, 32);
  if (key === "statusCode") return typeof value === "number" && Number.isInteger(value) && value >= 100 && value <= 599;
  if (typeof value !== "string") return false;
  if (key === "addressClass") return value === "public";
  if (key === "protocol") return value === "TLSv1.2" || value === "TLSv1.3";
  if (key === "finalScheme") return value === "http" || value === "https";
  return controlId === "DS-TLS-02" && TRANSPORT_ERRORS.includes(value as PinnedTransportErrorCode);
}

function observedHostnames(run: ReturnType<typeof parsePublicAuditRunV1>): ReadonlySet<string> {
  return new Set([run.hostname, run.finalHostname, ...run.redirectChain.flatMap(({ fromHostname, toHostname }) => [fromHostname, toHostname])]);
}

function isUnavailableCause(
  value: string,
): value is Extract<PublicAuditLunaRecheckResultV1, { status: "unavailable" }>["causeCode"] {
  return value === "observer_result_invalid" || value === "observation_empty" || TRANSPORT_ERRORS.includes(value as PinnedTransportErrorCode);
}

function isCount(value: unknown, max: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= max;
}

function hasExactKeys(record: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(record).length === keys.length && keys.every((key) => Object.hasOwn(record, key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOneOf<const T extends readonly string[]>(values: T, value: unknown): value is T[number] {
  return typeof value === "string" && values.includes(value);
}

function invalid(): never {
  throw new Error("invalid_public_audit_luna_recheck_context");
}
