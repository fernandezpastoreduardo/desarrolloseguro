import type { ScanCheck } from "@desarrolloseguro/persistence";
import type {
  TransportV1Evidence,
  TransportV1ObservationSource,
  TransportV1ProbeResult,
} from "./transport-v1-executor.js";

type ProbeControl = "DS-DNS-01" | "DS-TLS-01" | "DS-HTTP-01" | "DS-HDR-01";

/**
 * Presents the already-sanitized checks of one isolated transport run as an observation source so the
 * existing deterministic baseline projection can be reused unchanged. It performs no I/O.
 */
export function createTransportChecksReplaySourceV2(
  checks: readonly Pick<ScanCheck, "controlId" | "evidence">[],
): TransportV1ObservationSource {
  const replay = (controlId: ProbeControl) => async (): Promise<TransportV1ProbeResult> => {
    const check = checks.find((candidate) => candidate.controlId === controlId);
    const evidence: TransportV1Evidence = {};
    let errorCode: TransportV1ProbeResult["errorCode"];
    for (const [key, value] of Object.entries(check?.evidence ?? {})) {
      if (key === "probeErrorCode") {
        if (typeof value === "string") errorCode = value as TransportV1ProbeResult["errorCode"];
      } else if (typeof value === "boolean" || typeof value === "number" || typeof value === "string") {
        evidence[key] = value;
      }
    }
    return { evidence, requestsCount: 0, bytesCount: 0, ...(errorCode === undefined ? {} : { errorCode }) };
  };
  return {
    sourceKind: "network",
    observeDns: replay("DS-DNS-01"),
    observeTls: replay("DS-TLS-01"),
    observeHttp: replay("DS-HTTP-01"),
    observeHeaders: replay("DS-HDR-01"),
  };
}
