import { normalizeHostname, type PublicAuditLunaToolRequestV2 } from "@desarrolloseguro/core";

export const PUBLIC_AUDIT_LUNA_RECHECK_PROXY_PROTOCOL_VERSION_V2 = 2 as const;
export const PUBLIC_AUDIT_LUNA_RECHECK_PROXY_REQUEST_LIMIT_V2 = 4 * 1_024;
export const PUBLIC_AUDIT_LUNA_RECHECK_PROXY_RESPONSE_LIMIT_V2 = 4 * 1_024;
export const PUBLIC_AUDIT_LUNA_RECHECK_PROXY_MAX_REQUESTS_V2 = 24;
export const PUBLIC_AUDIT_LUNA_RECHECK_PROXY_MAX_BYTES_V2 = 2 * 1_024 * 1_024;

const CONTROL_IDS = ["DS-DNS-01", "DS-TLS-01", "DS-TLS-02", "DS-HTTP-01", "DS-HDR-01"] as const;
const PHASES = ["before_consent", "rejected", "accepted", "withdrawn"] as const;
const CAUSES = ["dns_resolution_failed", "dns_resolution_blocked", "connection_failed", "broker_failed", "request_aborted",
  "request_timeout", "response_size_limit_exceeded", "https_request_failed", "http_request_failed",
  "invalid_http_response", "redirect_limit_exceeded", "redirect_origin_not_allowlisted",
  "redirect_path_not_allowlisted", "tls_certificate_invalid", "tls_handshake_failed", "transport_failed"] as const;
const EVIDENCE_KEYS: Readonly<Record<RecheckControlIdV2, readonly string[]>> = {
  "DS-DNS-01": ["addressClass", "aRecordCount", "aaaaRecordCount"],
  "DS-TLS-01": ["certificateValid", "hostnameMatches", "protocol"],
  "DS-TLS-02": ["tls10Accepted", "tls11Accepted", "tls12Accepted", "tls13Accepted",
    "tls10ProbeError", "tls11ProbeError", "tls12ProbeError", "tls13ProbeError"],
  "DS-HTTP-01": ["statusCode", "redirectedToHttps", "finalScheme"],
  "DS-HDR-01": ["finalScheme", "hsts", "nosniff", "frameProtection", "referrerPolicy", "csp"],
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

type RecheckToolRequestV2 = Extract<PublicAuditLunaToolRequestV2, { kind: "request_recheck" }>;
export type PublicAuditLunaRecheckProxyIdentityV2 = { analysisId: string; runId: string; requestId: string };
export type PublicAuditLunaRecheckProxyRequestV2 = PublicAuditLunaRecheckProxyIdentityV2 & {
  protocolVersion: typeof PUBLIC_AUDIT_LUNA_RECHECK_PROXY_PROTOCOL_VERSION_V2;
  kind: "recheck";
  controlId: RecheckControlIdV2;
  hostname: string;
  phase: (typeof PHASES)[number];
};
export type PublicAuditLunaRecheckProxyResponseV2 = PublicAuditLunaRecheckProxyIdentityV2 & {
  protocolVersion: typeof PUBLIC_AUDIT_LUNA_RECHECK_PROXY_PROTOCOL_VERSION_V2;
  kind: "recheck_result";
  controlId: RecheckControlIdV2;
  hostname: string;
  phase: (typeof PHASES)[number];
  status: "rechecked" | "unavailable";
  evidence: Record<string, boolean | number | string>;
  requestsCount: number;
  bytesCount: number;
  causeCode: (typeof CAUSES)[number] | null;
};
type RecheckControlIdV2 = RecheckToolRequestV2["controlId"];

/** Parses the only network operation the Worker may request from the per-job egress proxy. */
export function parsePublicAuditLunaRecheckProxyRequestV2(input: unknown): PublicAuditLunaRecheckProxyRequestV2 {
  try {
    if (!isRecord(input) || !exactKeys(input, ["protocolVersion", "kind", "analysisId", "runId", "requestId", "controlId", "hostname", "phase"]) ||
        input.protocolVersion !== 2 || input.kind !== "recheck" || !validIdentity(input) ||
        !isOneOf(CONTROL_IDS, input.controlId) || !isOneOf(PHASES, input.phase) || !isCanonicalHostname(input.hostname)) invalid();
    return {
      protocolVersion: 2,
      kind: "recheck",
      analysisId: input.analysisId as string,
      runId: input.runId as string,
      requestId: input.requestId as string,
      controlId: input.controlId as RecheckControlIdV2,
      hostname: input.hostname as string,
      phase: input.phase as (typeof PHASES)[number],
    };
  } catch {
    throw new Error("public_audit_luna_recheck_proxy_request_invalid");
  }
}

/** Parses and binds a sanitized proxy result to the exact request that authorized it. */
export function parsePublicAuditLunaRecheckProxyResponseV2(
  input: unknown,
  requestInput: unknown,
): PublicAuditLunaRecheckProxyResponseV2 {
  try {
    const request = parsePublicAuditLunaRecheckProxyRequestV2(requestInput);
    if (!isRecord(input) || !exactKeys(input, ["protocolVersion", "kind", "analysisId", "runId", "requestId", "controlId", "hostname", "phase", "status", "evidence", "requestsCount", "bytesCount", "causeCode"]) ||
        input.protocolVersion !== 2 || input.kind !== "recheck_result" ||
        input.analysisId !== request.analysisId || input.runId !== request.runId || input.requestId !== request.requestId ||
        input.controlId !== request.controlId || input.hostname !== request.hostname || input.phase !== request.phase ||
        input.status !== "rechecked" && input.status !== "unavailable" || !isRecord(input.evidence) ||
        Object.keys(input.evidence).some((key) => !EVIDENCE_KEYS[request.controlId].includes(key)) ||
        !validEvidence(request.controlId, input.evidence) || !isIntegerInRange(input.requestsCount, 0, PUBLIC_AUDIT_LUNA_RECHECK_PROXY_MAX_REQUESTS_V2) ||
        !isIntegerInRange(input.bytesCount, 0, PUBLIC_AUDIT_LUNA_RECHECK_PROXY_MAX_BYTES_V2) ||
        input.causeCode !== null && !isOneOf(CAUSES, input.causeCode) ||
        input.status === "unavailable" && (input.causeCode === null || Object.keys(input.evidence).length !== 0) ||
        input.status === "rechecked" && Object.keys(input.evidence).length === 0) invalid();
    return {
      protocolVersion: 2,
      kind: "recheck_result",
      analysisId: request.analysisId,
      runId: request.runId,
      requestId: request.requestId,
      controlId: request.controlId,
      hostname: request.hostname,
      phase: request.phase,
      status: input.status,
      evidence: { ...input.evidence } as Record<string, boolean | number | string>,
      requestsCount: input.requestsCount,
      bytesCount: input.bytesCount,
      causeCode: input.causeCode as (typeof CAUSES)[number] | null,
    };
  } catch {
    throw new Error("public_audit_luna_recheck_proxy_response_invalid");
  }
}

function validEvidence(controlId: RecheckControlIdV2, evidence: Record<string, unknown>): boolean {
  return Object.entries(evidence).every(([key, value]) => {
    if (["certificateValid", "hostnameMatches", "redirectedToHttps", "hsts", "nosniff", "frameProtection", "referrerPolicy", "csp",
      "tls10Accepted", "tls11Accepted", "tls12Accepted", "tls13Accepted"].includes(key)) return typeof value === "boolean";
    if (["aRecordCount", "aaaaRecordCount"].includes(key)) return isIntegerInRange(value, 0, 32);
    if (key === "statusCode") return isIntegerInRange(value, 100, 599);
    if (key === "addressClass") return value === "public" || value === "contains_non_public" || value === "unknown";
    if (key === "protocol") return value === "TLSv1.2" || value === "TLSv1.3";
    if (key === "finalScheme") return value === "http" || value === "https";
    return controlId === "DS-TLS-02" && isOneOf(CAUSES, value);
  });
}

function validIdentity(value: Record<string, unknown>): boolean {
  const ids = [value.analysisId, value.runId, value.requestId];
  return ids.every((id) => typeof id === "string" && UUID.test(id)) && new Set(ids).size === 3;
}
function isCanonicalHostname(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try { return normalizeHostname(value) === value; } catch { return false; }
}
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null && !Array.isArray(value); }
function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean { return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key)); }
function isOneOf<const T extends readonly string[]>(values: T, value: unknown): value is T[number] { return typeof value === "string" && values.includes(value); }
function isIntegerInRange(value: unknown, min: number, max: number): value is number { return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max; }
function invalid(): never { throw new Error("invalid_public_audit_luna_recheck_proxy_protocol_v2"); }
