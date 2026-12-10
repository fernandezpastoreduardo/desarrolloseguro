import {
  parsePublicAuditLunaResponseV1,
  type PublicAuditSourceRegistryV1,
} from "@desarrolloseguro/core";
import { safeTransportErrorCode, type PinnedTransportErrorCode } from "./pinned-transport-error.js";
import { MAX_TRANSPORT_BYTES_PER_SCAN, MAX_TRANSPORT_REQUESTS_PER_SCAN } from "./transport-v1-executor-protocol.js";
import type { TransportV1ObservationSource, TransportV1ProbeResult } from "./transport-v1-executor.js";

const SAFE_TRANSPORT_CODES = new Set<PinnedTransportErrorCode>([
  "dns_resolution_failed", "connection_failed", "broker_failed", "request_aborted", "request_timeout",
  "response_size_limit_exceeded", "https_request_failed", "http_request_failed", "invalid_http_response",
  "redirect_limit_exceeded", "redirect_origin_not_allowlisted", "redirect_path_not_allowlisted",
  "tls_certificate_invalid", "tls_handshake_failed", "transport_failed",
]);

type RecheckControlIdV1 = "DS-DNS-01" | "DS-TLS-01" | "DS-TLS-02" | "DS-HTTP-01" | "DS-HDR-01";
type RecheckPhaseV1 = "before_consent" | "rejected" | "accepted" | "withdrawn";
type RecheckUnavailableCauseCodeV1 = PinnedTransportErrorCode | "observer_result_invalid" | "observation_empty";

export type PublicAuditLunaRecheckResultV1 =
  | { status: "no_request" }
  | { status: "unsupported_request" }
  | { status: "cancelled" }
  | { status: "unavailable"; controlId: RecheckControlIdV1; hostname: string; phase: RecheckPhaseV1; causeCode: RecheckUnavailableCauseCodeV1 }
  | { status: "rechecked"; controlId: RecheckControlIdV1; hostname: string; phase: RecheckPhaseV1; evidence: Record<string, boolean | number | string>; requestsCount: number; bytesCount: number; causeCode: PinnedTransportErrorCode | null };

export type PublicAuditLunaRecheckToolDependenciesV1 = { source: TransportV1ObservationSource };

/** Executes one run-bound deterministic recheck without accepting model-controlled network data. */
export function createPublicAuditLunaRecheckToolV1(
  dependencies: PublicAuditLunaRecheckToolDependenciesV1,
): {
  execute(responseInput: unknown, runInput: unknown, registry: PublicAuditSourceRegistryV1, signal: AbortSignal): Promise<PublicAuditLunaRecheckResultV1>;
} {
  return {
    async execute(responseInput, runInput, registry, signal) {
      if (!isAbortSignal(signal)) throw new Error("public_audit_luna_recheck_signal_invalid");
      if (signal.aborted) return { status: "cancelled" };
      let request;
      try {
        request = parsePublicAuditLunaResponseV1(responseInput, runInput, registry).toolRequest;
      } catch {
        throw new Error("public_audit_luna_recheck_input_invalid");
      }
      if (request === null) return { status: "no_request" };
      if (request.kind !== "recheck_control") return { status: "unsupported_request" };
      if (signal.aborted) return { status: "cancelled" };

      const { controlId, hostname, phase } = request;
      try {
        const probe = await executeFixedProbe(dependencies.source, controlId, hostname, signal);
        if (signal.aborted) return { status: "cancelled" };
        if (!isValidProbe(probe)) return unavailable(controlId, hostname, phase, "observer_result_invalid");
        const evidence = projectEvidence(controlId, probe.evidence);
        if (Object.keys(evidence).length === 0 && !probe.errorCode) {
          return unavailable(controlId, hostname, phase, "observation_empty");
        }
        return {
          status: "rechecked",
          controlId,
          hostname,
          phase,
          evidence,
          requestsCount: probe.requestsCount,
          bytesCount: probe.bytesCount,
          causeCode: probe.errorCode ?? null,
        };
      } catch (error) {
        if (signal.aborted) return { status: "cancelled" };
        return unavailable(controlId, hostname, phase, safeTransportErrorCode(error, "transport_failed"));
      }
    },
  };
}

async function executeFixedProbe(
  source: TransportV1ObservationSource,
  controlId: RecheckControlIdV1,
  hostname: string,
  signal: AbortSignal,
): Promise<TransportV1ProbeResult> {
  switch (controlId) {
    case "DS-DNS-01": return source.observeDns(hostname, signal, "/");
    case "DS-TLS-01":
    case "DS-TLS-02": return source.observeTls(hostname, signal, "/");
    case "DS-HTTP-01": return source.observeHttp(hostname, "GET", signal, "/");
    case "DS-HDR-01": return source.observeHeaders(hostname, signal, "/");
  }
}

function projectEvidence(controlId: RecheckControlIdV1, input: TransportV1ProbeResult["evidence"]): Record<string, boolean | number | string> {
  const keys = evidenceKeysFor(controlId);
  return Object.fromEntries(Object.entries(input).filter(([key, value]) =>
    keys.has(key) && isAllowedEvidenceValue(controlId, key, value)));
}

function evidenceKeysFor(controlId: RecheckControlIdV1): ReadonlySet<string> {
  switch (controlId) {
    case "DS-DNS-01": return new Set(["addressClass", "aRecordCount", "aaaaRecordCount"]);
    case "DS-TLS-01": return new Set(["certificateValid", "hostnameMatches", "protocol"]);
    case "DS-TLS-02": return new Set([
      "tls10Accepted", "tls11Accepted", "tls12Accepted", "tls13Accepted",
      "tls10ProbeError", "tls11ProbeError", "tls12ProbeError", "tls13ProbeError",
    ]);
    case "DS-HTTP-01": return new Set(["statusCode", "redirectedToHttps", "finalScheme"]);
    case "DS-HDR-01": return new Set(["finalScheme", "hsts", "nosniff", "frameProtection", "referrerPolicy", "csp"]);
  }
}

function isAllowedEvidenceValue(controlId: RecheckControlIdV1, key: string, value: unknown): boolean {
  if (["certificateValid", "hostnameMatches", "redirectedToHttps", "hsts", "nosniff", "frameProtection", "referrerPolicy", "csp", "tls10Accepted", "tls11Accepted", "tls12Accepted", "tls13Accepted"].includes(key)) {
    return typeof value === "boolean";
  }
  if (key === "aRecordCount" || key === "aaaaRecordCount") {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 32;
  }
  if (key === "statusCode") {
    return typeof value === "number" && Number.isInteger(value) && value >= 100 && value <= 599;
  }
  if (typeof value !== "string") return false;
  if (key === "addressClass") return value === "public";
  if (key === "protocol") return value === "TLSv1.2" || value === "TLSv1.3";
  if (key === "finalScheme") return value === "http" || value === "https";
  return controlId === "DS-TLS-02" && SAFE_TRANSPORT_CODES.has(value as PinnedTransportErrorCode);
}

function isValidProbe(value: unknown): value is TransportV1ProbeResult {
  return isRecord(value) && isRecord(value.evidence) &&
    Object.values(value.evidence).every((item) => typeof item === "boolean" || typeof item === "string" ||
      typeof item === "number" && Number.isFinite(item)) &&
    Number.isSafeInteger(value.requestsCount) && (value.requestsCount as number) >= 0 &&
    (value.requestsCount as number) <= MAX_TRANSPORT_REQUESTS_PER_SCAN &&
    Number.isSafeInteger(value.bytesCount) && (value.bytesCount as number) >= 0 &&
    (value.bytesCount as number) <= MAX_TRANSPORT_BYTES_PER_SCAN &&
    (value.errorCode === undefined || typeof value.errorCode === "string" && SAFE_TRANSPORT_CODES.has(value.errorCode as PinnedTransportErrorCode));
}

function unavailable(
  controlId: RecheckControlIdV1,
  hostname: string,
  phase: RecheckPhaseV1,
  causeCode: RecheckUnavailableCauseCodeV1,
): PublicAuditLunaRecheckResultV1 {
  return { status: "unavailable", controlId, hostname, phase, causeCode };
}

function isAbortSignal(value: unknown): value is AbortSignal {
  return typeof value === "object" && value !== null && typeof (value as AbortSignal).aborted === "boolean" &&
    typeof (value as AbortSignal).addEventListener === "function" &&
    typeof (value as AbortSignal).removeEventListener === "function";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
