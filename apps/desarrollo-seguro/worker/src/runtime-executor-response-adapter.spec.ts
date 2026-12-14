import { describe, expect, it } from "vitest";
import type { ScanRunInput } from "@desarrolloseguro/persistence";
import { SCAN_FAILURE_CODES } from "@desarrolloseguro/core";
import { adaptRuntimeExecutorResponse } from "./runtime-executor-response-adapter.js";
import type { TransportV1ExecutorRequest } from "./transport-v1-executor-protocol.js";

const REQUEST: TransportV1ExecutorRequest = {
  protocolVersion: 1,
  requestId: "11111111-1111-4111-8111-111111111111",
  hostname: "sample.example.net",
  profileVersion: "transport-v1",
};

describe("adaptRuntimeExecutorResponse", () => {
  it("returns the validated executor result", () => {
    const result = makeResult();
    expect(adaptRuntimeExecutorResponse({
      protocolVersion: 1,
      requestId: REQUEST.requestId,
      result: serializeResult(result),
    }, REQUEST)).toEqual({ kind: "success", result });
  });

  it.each([
    ["protocol version", { protocolVersion: 2, requestId: REQUEST.requestId, result: makeResult() }],
    ["request ID", { protocolVersion: 1, requestId: "22222222-2222-4222-8222-222222222222", result: makeResult() }],
  ])("rejects an incorrect %s using the existing protocol error", (_label, input) => {
    expect(() => adaptRuntimeExecutorResponse(input, REQUEST)).toThrow("executor_response_invalid");
  });

  it("rejects a malformed result with the executor-result error", () => {
    expect(() => adaptRuntimeExecutorResponse({
      protocolVersion: 1,
      requestId: REQUEST.requestId,
      result: {},
    }, REQUEST)).toThrow("executor_result_invalid");
  });

  it("preserves the exact domain-v5 route and query as the expected executor scope", () => {
    const context: TransportV1ExecutorRequest = {
      ...REQUEST,
      profileVersion: "domain-v5",
      targetUrl: "https://sample.example.net/careers?campaign=summer",
    };
    const result = makeDomainV5Result("/careers?campaign=summer");

    expect(adaptRuntimeExecutorResponse({
      protocolVersion: 1,
      requestId: context.requestId,
      result: serializeResult(result),
    }, context)).toEqual({ kind: "success", result });
  });

  it("rejects a domain-v5 scope that differs from the exact route and query", () => {
    const context: TransportV1ExecutorRequest = {
      ...REQUEST,
      profileVersion: "domain-v5",
      targetUrl: "https://sample.example.net/careers?campaign=summer",
    };

    expect(() => adaptRuntimeExecutorResponse({
      protocolVersion: 1,
      requestId: context.requestId,
      result: serializeResult(makeDomainV5Result("/careers")),
    }, context)).toThrow("executor_result_invalid");
  });

  it("uses root scope when the context has no target URL", () => {
    const result = adaptRuntimeExecutorResponse({
      protocolVersion: 1,
      requestId: REQUEST.requestId,
      result: serializeResult(makeResult()),
    }, REQUEST);

    expect(result).toMatchObject({ kind: "success", result: { scope: ["/"] } });
  });

  it("normalizes request_invalid to transport_failed", () => {
    expect(adaptRuntimeExecutorResponse({
      protocolVersion: 1,
      requestId: REQUEST.requestId,
      errorCode: "request_invalid",
    }, REQUEST)).toEqual({ kind: "failure", failureCode: "transport_failed" });
  });

  it.each(SCAN_FAILURE_CODES)("preserves executor failure code %s", (failureCode) => {
    const outcome = adaptRuntimeExecutorResponse({
      protocolVersion: 1,
      requestId: REQUEST.requestId,
      errorCode: failureCode,
    }, REQUEST);

    expect(outcome).toEqual({ kind: "failure", failureCode });
  });

  it("preserves both validated diagnostics on a failure outcome", () => {
    const diagnostic = {
      category: "network_observation_unavailable",
      probeFailures: [{ operation: "dns", code: "dns_resolution_failed" }],
    } as const;
    const failureDiagnostic = {
      stage: "public_policy_assessment",
      code: "executor_application_failed",
    } as const;

    expect(adaptRuntimeExecutorResponse({
      protocolVersion: 1,
      requestId: REQUEST.requestId,
      errorCode: "executor_failed",
      diagnostic,
      failureDiagnostic,
    }, REQUEST)).toEqual({
      kind: "failure",
      failureCode: "executor_failed",
      diagnostic,
      failureDiagnostic,
    });
  });
});

function makeResult(): Omit<ScanRunInput, "jobId" | "leaseToken" | "hostname" | "profileVersion"> {
  const observedAt = new Date("2026-11-10T12:00:00.000Z");
  const controlIds = ["DS-DNS-01", "DS-TLS-01", "DS-HTTP-01", "DS-HTTP-01", "DS-HDR-01"];
  const methods = ["DNS", "TLS", "HEAD", "GET", "GET"];
  return {
    scannerVersion: "transport-v1-network-adapter-1",
    startedAt: observedAt,
    completedAt: observedAt,
    verdict: "inconclusive",
    scope: ["/"],
    checks: methods.map((method, index) => ({
      controlId: controlIds[index],
      status: "unknown",
      required: true,
      severity: "high",
      observedAt,
      targetPath: "/",
      method,
      summary: "Fixture observation.",
      limitation: "Fixture only.",
      evidence: {},
    })),
    metrics: { requestsCount: 0, bytesCount: 0, durationMs: 0, pagesCount: 0 },
  };
}

function makeDomainV5Result(targetPath: string): Omit<
  ScanRunInput,
  "jobId" | "leaseToken" | "hostname" | "profileVersion"
> {
  const observedAt = new Date("2026-11-27T22:00:00.000Z");
  const checks = [
    ["DS-DNS-01", "DNS"], ["DS-TLS-01", "TLS"], ["DS-TLS-02", "TLS"],
    ["DS-HTTP-01", "HEAD"], ["DS-HTTP-01", "GET"], ["DS-HDR-01", "GET"],
    ["DS-PRIV-04", "GET"], ["DS-PRIV-05", "GET"], ["DS-PRIV-06", "GET"], ["DS-QUAL-02", "GET"],
  ].map(([controlId, method]) => ({
    controlId,
    status: "unknown" as const,
    required: true as const,
    severity: "high",
    observedAt,
    targetPath,
    method,
    summary: "Fixture observation.",
    limitation: "Fixture only.",
    evidence: {},
  }));
  return {
    scannerVersion: "domain-v5-network-adapter-2",
    startedAt: observedAt,
    completedAt: observedAt,
    verdict: "inconclusive",
    scope: [targetPath],
    checks,
    metrics: { requestsCount: 0, bytesCount: 0, durationMs: 0, pagesCount: 0 },
  };
}

function serializeResult<T>(result: T): unknown {
  return JSON.parse(JSON.stringify(result)) as unknown;
}
