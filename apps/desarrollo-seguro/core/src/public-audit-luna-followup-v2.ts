import {
  parsePublicAuditLunaAdvisoryV2,
  parsePublicAuditLunaInputV2,
  type PublicAuditLunaInputV2,
  type PublicAuditLunaToolRequestV2,
} from "./public-audit-luna-advisory-v2.js";

export const PUBLIC_AUDIT_LUNA_FOLLOWUP_VERSION_V2 = "public-audit-luna-followup-v2" as const;
const MAX_SOURCE_BYTES = 32 * 1_024;
const MAX_RECHECK_BYTES = 2 * 1_024 * 1_024;
const MAX_RECHECK_REQUESTS = 24;
const TRANSPORT_CAUSES = ["dns_resolution_failed", "dns_resolution_blocked", "connection_failed", "broker_failed", "request_aborted",
  "request_timeout", "response_size_limit_exceeded", "https_request_failed", "http_request_failed",
  "invalid_http_response", "redirect_limit_exceeded", "redirect_origin_not_allowlisted",
  "redirect_path_not_allowlisted", "tls_certificate_invalid", "tls_handshake_failed", "transport_failed"] as const;
const RECHECK_EVIDENCE: Readonly<Record<string, readonly string[]>> = {
  "DS-DNS-01": ["addressClass", "aRecordCount", "aaaaRecordCount"],
  "DS-TLS-01": ["certificateValid", "hostnameMatches", "protocol"],
  "DS-TLS-02": ["tls10Accepted", "tls11Accepted", "tls12Accepted", "tls13Accepted",
    "tls10ProbeError", "tls11ProbeError", "tls12ProbeError", "tls13ProbeError"],
  "DS-HTTP-01": ["statusCode", "redirectedToHttps", "finalScheme"],
  "DS-HDR-01": ["finalScheme", "hsts", "nosniff", "frameProtection", "referrerPolicy", "csp"],
};

export type PublicAuditLunaFollowupV2 =
  | { policyVersion: typeof PUBLIC_AUDIT_LUNA_FOLLOWUP_VERSION_V2; kind: "registered_source";
      evidenceRefs: string[]; source: { sourceRef: string; version: string; sha256: string; untrustedText: string } }
  | { policyVersion: typeof PUBLIC_AUDIT_LUNA_FOLLOWUP_VERSION_V2; kind: "recheck"; evidenceRefs: string[];
      result: { status: "rechecked" | "unavailable"; controlId: string; hostname: string; phase: string;
        evidence: Record<string, boolean | number | string>; requestsCount: number; bytesCount: number; causeCode: string | null } };

/** Validates one source/recheck follow-up against the original manifest and terminal request. */
export function parsePublicAuditLunaFollowupV2(
  input: unknown,
  manifestInput: unknown,
  advisoryInput: unknown,
): PublicAuditLunaFollowupV2 {
  try {
    const manifest = parsePublicAuditLunaInputV2(manifestInput);
    const advisory = parsePublicAuditLunaAdvisoryV2(advisoryInput, manifest);
    if (advisory.terminal.kind === "candidate_report" || !isRecord(input) ||
        input.policyVersion !== PUBLIC_AUDIT_LUNA_FOLLOWUP_VERSION_V2 ||
        !sameRefs(input.evidenceRefs, advisory.terminal.evidenceRefs)) invalid();
    return advisory.terminal.kind === "request_registered_source"
      ? parseSourceFollowup(input, advisory.terminal, manifest)
      : parseRecheckFollowup(input, advisory.terminal, manifest);
  } catch {
    throw new Error("public_audit_luna_followup_v2_invalid");
  }
}

function parseSourceFollowup(
  input: Record<string, unknown>, request: Extract<PublicAuditLunaToolRequestV2, { kind: "request_registered_source" }>,
  manifest: PublicAuditLunaInputV2,
): PublicAuditLunaFollowupV2 {
  if (!exactKeys(input, ["policyVersion", "kind", "evidenceRefs", "source"]) || input.kind !== "registered_source" ||
      !isRecord(input.source) || !exactKeys(input.source, ["sourceRef", "version", "sha256", "untrustedText"]) ||
      input.source.sourceRef !== request.sourceRef || input.source.version !== request.version ||
      !manifest.sources.some(({ sourceRef, version }) => sourceRef === request.sourceRef && version === request.version) ||
      typeof input.source.sha256 !== "string" || !/^[a-f0-9]{64}$/u.test(input.source.sha256) ||
      typeof input.source.untrustedText !== "string" || Buffer.byteLength(input.source.untrustedText, "utf8") > MAX_SOURCE_BYTES) invalid();
  return { policyVersion: PUBLIC_AUDIT_LUNA_FOLLOWUP_VERSION_V2, kind: "registered_source",
    evidenceRefs: [...request.evidenceRefs], source: { sourceRef: request.sourceRef, version: request.version,
      sha256: input.source.sha256, untrustedText: input.source.untrustedText } };
}

function parseRecheckFollowup(
  input: Record<string, unknown>, request: Extract<PublicAuditLunaToolRequestV2, { kind: "request_recheck" }>,
  manifest: PublicAuditLunaInputV2,
): PublicAuditLunaFollowupV2 {
  if (!exactKeys(input, ["policyVersion", "kind", "evidenceRefs", "result"]) || input.kind !== "recheck" ||
      !isRecord(input.result) || !exactKeys(input.result, ["status", "controlId", "hostname", "phase", "evidence", "requestsCount", "bytesCount", "causeCode"]) ||
      input.result.controlId !== request.controlId || input.result.hostname !== request.hostname || input.result.phase !== request.phase ||
      input.result.status !== "rechecked" && input.result.status !== "unavailable" ||
      !isRecord(input.result.evidence) || Object.keys(input.result.evidence).some((key) => !RECHECK_EVIDENCE[request.controlId]?.includes(key)) ||
      !validRecheckValues(request.controlId, input.result.evidence) ||
      !isInteger(input.result.requestsCount) || input.result.requestsCount < 0 || input.result.requestsCount > MAX_RECHECK_REQUESTS ||
      !isInteger(input.result.bytesCount) || input.result.bytesCount < 0 || input.result.bytesCount > MAX_RECHECK_BYTES ||
      input.result.causeCode !== null && !isOneOf(TRANSPORT_CAUSES, input.result.causeCode) ||
      input.result.status === "unavailable" && (input.result.causeCode === null || Object.keys(input.result.evidence).length !== 0) ||
      !observed(manifest, request.hostname, request.phase)) invalid();
  return { policyVersion: PUBLIC_AUDIT_LUNA_FOLLOWUP_VERSION_V2, kind: "recheck", evidenceRefs: [...request.evidenceRefs],
    result: { status: input.result.status, controlId: request.controlId, hostname: request.hostname, phase: request.phase,
      evidence: { ...input.result.evidence } as Record<string, boolean | number | string>,
      requestsCount: input.result.requestsCount, bytesCount: input.result.bytesCount, causeCode: input.result.causeCode as string | null } };
}

function validRecheckValues(controlId: string, evidence: Record<string, unknown>): boolean {
  return Object.entries(evidence).every(([key, value]) => {
    if (["certificateValid", "hostnameMatches", "redirectedToHttps", "hsts", "nosniff", "frameProtection", "referrerPolicy", "csp",
      "tls10Accepted", "tls11Accepted", "tls12Accepted", "tls13Accepted"].includes(key)) return typeof value === "boolean";
    if (["aRecordCount", "aaaaRecordCount"].includes(key)) return isInteger(value) && value >= 0 && value <= 32;
    if (key === "statusCode") return isInteger(value) && value >= 100 && value <= 599;
    if (key === "addressClass") return value === "public" || value === "contains_non_public" || value === "unknown";
    if (key === "protocol") return value === "TLSv1.2" || value === "TLSv1.3";
    if (key === "finalScheme") return value === "http" || value === "https";
    return controlId === "DS-TLS-02" && isOneOf(TRANSPORT_CAUSES, value);
  });
}

function observed(manifest: PublicAuditLunaInputV2, hostname: string, phase: string): boolean {
  return [manifest.run.hostname, manifest.run.finalHostname,
    ...manifest.evidence.flatMap((evidence) => [evidence.hostname, evidence.toHostname])]
    .includes(hostname) && (manifest.run.consentStates as Record<string, string>)[phase] !== undefined;
}
function sameRefs(value: unknown, expected: readonly string[]): boolean {
  return Array.isArray(value) && value.length === expected.length && value.every((ref, index) => ref === expected[index]);
}
function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null && !Array.isArray(value); }
function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean { return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key)); }
function isInteger(value: unknown): value is number { return typeof value === "number" && Number.isSafeInteger(value); }
function isOneOf<const T extends readonly string[]>(values: T, value: unknown): value is T[number] { return typeof value === "string" && values.includes(value); }
function invalid(): never { throw new Error("invalid_public_audit_luna_followup_v2"); }
