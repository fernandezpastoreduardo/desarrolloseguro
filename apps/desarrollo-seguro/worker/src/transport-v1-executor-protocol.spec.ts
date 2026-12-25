import { describe, expect, it } from "vitest";
import { parseTransportV1ExecutorRequest } from "./transport-v1-executor-protocol.js";

const requestId = "123e4567-e89b-42d3-a456-426614174001";
const analysisId = "123e4567-e89b-42d3-a456-426614174002";

describe("transport v1 executor request protocol", () => {
  it("keeps legacy requests valid without a public analysis id", () => {
    expect(parseTransportV1ExecutorRequest({
      protocolVersion: 1,
      requestId,
      hostname: "example.org",
      profileVersion: "transport-v1",
    })).toEqual({
      protocolVersion: 1,
      requestId,
      hostname: "example.org",
      profileVersion: "transport-v1",
    });
  });

  it("accepts a canonical public analysis id on a legacy profile", () => {
    expect(parseTransportV1ExecutorRequest({
      protocolVersion: 1,
      requestId,
      hostname: "example.org",
      profileVersion: "transport-v1",
      publicAuditAnalysisId: analysisId,
    })).toMatchObject({ publicAuditAnalysisId: analysisId });
  });

  it("accepts a public analysis id alongside the exact domain-v5 target", () => {
    expect(parseTransportV1ExecutorRequest({
      protocolVersion: 1,
      requestId,
      hostname: "example.org",
      profileVersion: "domain-v5",
      targetUrl: "https://example.org/careers?source=lab",
      publicAuditAnalysisId: analysisId,
    })).toMatchObject({
      targetUrl: "https://example.org/careers?source=lab",
      publicAuditAnalysisId: analysisId,
    });
  });

  it.each([
    ["non-canonical UUID", "123e4567-e89b-42d3-a456-42661417400Z"],
    ["uppercase UUID", "123E4567-E89B-42D3-A456-426614174002"],
    ["wrong UUID shape", "123e4567-e89b-42d3-a456-426614174002-extra"],
    ["empty value", ""],
  ])("rejects %s for publicAuditAnalysisId", (_description, value) => {
    expect(() => parseTransportV1ExecutorRequest({
      protocolVersion: 1,
      requestId,
      hostname: "example.org",
      profileVersion: "transport-v1",
      publicAuditAnalysisId: value,
    })).toThrow("executor_request_invalid");
  });

  it("accepts the network progress flag only as true, and keeps it on the parsed request", () => {
    const base = { protocolVersion: 1, requestId: "5f0f3c0e-7f7b-4a57-9d2e-0c5f1b6a9e11", hostname: "sample.example.net", profileVersion: "transport-v1" };

    expect(parseTransportV1ExecutorRequest({ ...base, networkProgress: true })).toEqual({ ...base, networkProgress: true });
    expect(parseTransportV1ExecutorRequest(base)).not.toHaveProperty("networkProgress");
    expect(() => parseTransportV1ExecutorRequest({ ...base, networkProgress: false })).toThrow("executor_request_invalid");
    expect(() => parseTransportV1ExecutorRequest({ ...base, networkProgress: "true" })).toThrow("executor_request_invalid");
  });

  it("accepts the skip-privacy flag only as true, together with the other optional flags", () => {
    const base = { protocolVersion: 1, requestId: "5f0f3c0e-7f7b-4a57-9d2e-0c5f1b6a9e11", hostname: "sample.example.net", profileVersion: "transport-v1" };

    expect(parseTransportV1ExecutorRequest({ ...base, networkProgress: true, skipPrivacyObservation: true })).toEqual({ ...base, networkProgress: true, skipPrivacyObservation: true });
    expect(parseTransportV1ExecutorRequest(base)).not.toHaveProperty("skipPrivacyObservation");
    expect(() => parseTransportV1ExecutorRequest({ ...base, skipPrivacyObservation: false })).toThrow("executor_request_invalid");
    expect(() => parseTransportV1ExecutorRequest({ ...base, skipPrivacyObservation: "true" })).toThrow("executor_request_invalid");
  });

  it("rejects null and unexpected extension fields", () => {
    expect(() => parseTransportV1ExecutorRequest({
      protocolVersion: 1,
      requestId,
      hostname: "example.org",
      profileVersion: "transport-v1",
      publicAuditAnalysisId: null,
    })).toThrow("executor_request_invalid");
    expect(() => parseTransportV1ExecutorRequest({
      protocolVersion: 1,
      requestId,
      hostname: "example.org",
      profileVersion: "transport-v1",
      publicAuditAnalysisId: analysisId,
      jobId: analysisId,
    })).toThrow("executor_request_invalid");
  });
});
