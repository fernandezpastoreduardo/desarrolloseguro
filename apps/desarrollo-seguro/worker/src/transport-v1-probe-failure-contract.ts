import type { PinnedTransportErrorCode } from "./pinned-transport-error.js";

export type NetworkProbeOperation = "dns" | "tls" | "http-head" | "http-get" | "headers";
export type NetworkProbeFailureCode = PinnedTransportErrorCode | "probe_unavailable" | "empty_evidence";
export type NetworkProbeFailure = { operation: NetworkProbeOperation; code: NetworkProbeFailureCode };

export const NETWORK_PROBE_OPERATIONS: readonly NetworkProbeOperation[] = [
  "dns",
  "tls",
  "http-head",
  "http-get",
  "headers",
];

export const NETWORK_PROBE_FAILURE_CODES: readonly NetworkProbeFailureCode[] = [
  "dns_resolution_failed",
  "connection_failed",
  "broker_failed",
  "request_aborted",
  "request_timeout",
  "response_size_limit_exceeded",
  "https_request_failed",
  "http_request_failed",
  "invalid_http_response",
  "redirect_limit_exceeded",
  "redirect_origin_not_allowlisted",
  "redirect_path_not_allowlisted",
  "tls_certificate_invalid",
  "tls_handshake_failed",
  "transport_failed",
  "probe_unavailable",
  "empty_evidence",
];

export function isNetworkProbeFailureList(value: unknown): value is NetworkProbeFailure[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > NETWORK_PROBE_OPERATIONS.length) {
    return false;
  }
  const seenOperations = new Set<string>();
  return value.every((item) => {
    if (
      item === null || typeof item !== "object" || Array.isArray(item) ||
      !isNetworkProbeOperation(item.operation) ||
      !isNetworkProbeFailureCode(item.code) ||
      seenOperations.has(item.operation)
    ) {
      return false;
    }
    seenOperations.add(item.operation);
    return true;
  });
}

function isNetworkProbeOperation(value: unknown): value is NetworkProbeOperation {
  return typeof value === "string" && NETWORK_PROBE_OPERATIONS.includes(value as NetworkProbeOperation);
}

function isNetworkProbeFailureCode(value: unknown): value is NetworkProbeFailureCode {
  return typeof value === "string" && NETWORK_PROBE_FAILURE_CODES.includes(value as NetworkProbeFailureCode);
}

export class NetworkObservationUnavailableError extends Error {
  constructor(readonly probeFailures: NetworkProbeFailure[]) {
    super("network_observation_unavailable");
    this.name = "NetworkObservationUnavailableError";
  }
}
