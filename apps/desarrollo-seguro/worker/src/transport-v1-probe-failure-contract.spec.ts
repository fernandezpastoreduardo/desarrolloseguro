import { describe, expect, it } from "vitest";
import {
  isNetworkProbeFailureList,
  NETWORK_PROBE_FAILURE_CODES,
  NETWORK_PROBE_OPERATIONS,
  NetworkObservationUnavailableError,
} from "./transport-v1-probe-failure-contract.js";

const invalidFailureLists: unknown[] = [
  [],
  Array.from({ length: NETWORK_PROBE_OPERATIONS.length + 1 }, (_, index) => ({
    operation: NETWORK_PROBE_OPERATIONS[index % NETWORK_PROBE_OPERATIONS.length],
    code: "probe_unavailable",
  })),
  [{ operation: "dns", code: "probe_unavailable" }, { operation: "dns", code: "empty_evidence" }],
  [{ operation: "tcp", code: "probe_unavailable" }],
  [{ operation: "dns", code: "unsupported_failure" }],
  [null],
  ["dns"],
];

describe("transport v1 probe failure contract", () => {
  it("retains the supported probe operations and failure codes", () => {
    expect(NETWORK_PROBE_OPERATIONS).toEqual(["dns", "tls", "http-head", "http-get", "headers"]);
    expect(NETWORK_PROBE_FAILURE_CODES).toContain("probe_unavailable");
    expect(NETWORK_PROBE_FAILURE_CODES).toContain("empty_evidence");
    expect(NETWORK_PROBE_FAILURE_CODES).toContain("request_timeout");
  });

  it("accepts one distinct valid failure per supported operation", () => {
    expect(isNetworkProbeFailureList([
      { operation: "dns", code: "dns_resolution_failed" },
      { operation: "tls", code: "tls_handshake_failed" },
      { operation: "http-head", code: "request_timeout" },
      { operation: "http-get", code: "http_request_failed" },
      { operation: "headers", code: "empty_evidence" },
    ])).toBe(true);
  });

  it.each(invalidFailureLists)("rejects malformed probe failure lists", (value) => {
    expect(isNetworkProbeFailureList(value)).toBe(false);
  });

  it("preserves the error name, message and diagnostic payload", () => {
    const failures = [{ operation: "dns", code: "probe_unavailable" }] as const;
    const error = new NetworkObservationUnavailableError([...failures]);

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("NetworkObservationUnavailableError");
    expect(error.message).toBe("network_observation_unavailable");
    expect(error.probeFailures).toEqual(failures);
  });
});
