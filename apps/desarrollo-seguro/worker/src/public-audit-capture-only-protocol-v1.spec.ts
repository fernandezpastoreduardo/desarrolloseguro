import { describe, expect, it } from "vitest";
import {
  PUBLIC_AUDIT_CAPTURE_EXPECTED_CHECKPOINTS_V1,
  PUBLIC_AUDIT_CAPTURE_PHASES_V1,
} from "./public-audit-capture-deterministic-observations-contract-v1.js";
import {
  parsePublicAuditCaptureOnlyReadyV1,
  parsePublicAuditCaptureOnlyRequestV1,
  parsePublicAuditCaptureOnlyResultV1,
  type PublicAuditCaptureOnlyRequestV1,
} from "./public-audit-capture-only-protocol-v1.js";

const IDENTITY = {
  analysisId: "123e4567-e89b-42d3-a456-426614174220",
  runId: "123e4567-e89b-42d3-a456-426614174221",
  requestId: "123e4567-e89b-42d3-a456-426614174222",
  requestedHostname: "example.org",
} as const;
const NOW = 1_800_000_000_000;

describe("public audit capture-only protocol v1", () => {
  it("parses a canonical request with a bounded deadline", () => {
    expect(parsePublicAuditCaptureOnlyRequestV1(request(), { now: () => NOW })).toEqual(request());
  });

  it.each([
    ["extra fields", { ...request(), leaseToken: "secret" }],
    ["repeated IDs", { ...request(), runId: IDENTITY.analysisId }],
    ["uppercase UUID", { ...request(), runId: IDENTITY.runId.toUpperCase() }],
    ["hostname mismatch", { ...request(), targetUrl: "https://other.example/" }],
    ["noncanonical hostname", { ...request(), requestedHostname: "Example.org" }],
    ["credentials", { ...request(), targetUrl: "https://user:pass@example.org/" }],
    ["query", { ...request(), targetUrl: "https://example.org/?campaign=x" }],
    ["fragment", { ...request(), targetUrl: "https://example.org/#contact" }],
    ["noncanonical URL", { ...request(), targetUrl: "https://example.org" }],
    ["unsupported protocol", { ...request(), targetUrl: "ftp://example.org/" }],
    ["invalid deadline", { ...request(), deadlineAt: NOW }],
  ])("rejects %s", (_description, input) => {
    expect(() => parsePublicAuditCaptureOnlyRequestV1(input, { now: () => NOW })).toThrow(
      "public_audit_capture_only_request_invalid",
    );
  });

  it("rejects a deadline that exceeds the coordinator limit", () => {
    expect(() => parsePublicAuditCaptureOnlyRequestV1(request(NOW + 435_001), { now: () => NOW }))
      .toThrow("public_audit_capture_only_request_invalid");
  });

  it("rejects a deadline beyond the configured shorter bound", () => {
    expect(() => parsePublicAuditCaptureOnlyRequestV1(request(NOW + 5_001), {
      now: () => NOW,
      maximumDurationMs: 5_000,
    })).toThrow("public_audit_capture_only_request_invalid");
  });

  it("validates readiness against the request tuple", () => {
    const expected = parseRequest();
    const ready = {
      protocolVersion: 1,
      kind: "ready",
      analysisId: IDENTITY.analysisId,
      runId: IDENTITY.runId,
      requestId: IDENTITY.requestId,
      requestedHostname: IDENTITY.requestedHostname,
    };
    expect(parsePublicAuditCaptureOnlyReadyV1(ready, expected, { now: () => NOW })).toEqual(ready);
    expect(() => parsePublicAuditCaptureOnlyReadyV1({ ...ready, requestId: IDENTITY.runId }, expected, { now: () => NOW }))
      .toThrow("public_audit_capture_only_ready_invalid");
    expect(() => parsePublicAuditCaptureOnlyReadyV1({ ...ready, extra: true }, expected, { now: () => NOW }))
      .toThrow("public_audit_capture_only_ready_invalid");
  });

  it("validates the terminal result and nested sanitized capture facts", () => {
    const expected = parseRequest();
    const captureResult = {
      contractVersion: 1,
      analysisId: IDENTITY.analysisId,
      runId: IDENTITY.runId,
      requestId: IDENTITY.requestId,
      requestedHostname: IDENTITY.requestedHostname,
      deterministicFacts: incompleteFacts(),
      captureComplete: false,
      captureCauseCode: "capture_observation_incomplete",
    };
    const terminal = {
      protocolVersion: 1,
      kind: "result",
      analysisId: IDENTITY.analysisId,
      runId: IDENTITY.runId,
      requestId: IDENTITY.requestId,
      requestedHostname: IDENTITY.requestedHostname,
      captureResult,
    };
    expect(parsePublicAuditCaptureOnlyResultV1(terminal, expected, { now: () => NOW })).toEqual(terminal);
    expect(() => parsePublicAuditCaptureOnlyResultV1({ ...terminal, runId: IDENTITY.requestId }, expected, { now: () => NOW }))
      .toThrow("public_audit_capture_only_result_invalid");
    expect(() => parsePublicAuditCaptureOnlyResultV1({ ...terminal, extra: true }, expected, { now: () => NOW }))
      .toThrow("public_audit_capture_only_result_invalid");
  });

  it("rejects a mismatched or malformed nested terminal result", () => {
    const expected = parseRequest();
    const terminal = terminalResult();
    expect(() => parsePublicAuditCaptureOnlyResultV1({
      ...terminal,
      captureResult: { ...terminal.captureResult, requestedHostname: "other.example" },
    }, expected, { now: () => NOW })).toThrow("public_audit_capture_only_result_invalid");
    expect(() => parsePublicAuditCaptureOnlyResultV1({
      ...terminal,
      captureResult: {
        ...terminal.captureResult,
        deterministicFacts: { ...terminal.captureResult.deterministicFacts, extra: "raw evidence" },
      },
    }, expected, { now: () => NOW })).toThrow("public_audit_capture_only_result_invalid");
  });

  it("rejects readiness and terminal results after the request deadline", () => {
    const expected = parseRequest();
    const ready = {
      protocolVersion: 1,
      kind: "ready",
      analysisId: IDENTITY.analysisId,
      runId: IDENTITY.runId,
      requestId: IDENTITY.requestId,
      requestedHostname: IDENTITY.requestedHostname,
    };
    expect(() => parsePublicAuditCaptureOnlyReadyV1(ready, expected, { now: () => NOW + 60_001 }))
      .toThrow("public_audit_capture_only_ready_invalid");
    expect(() => parsePublicAuditCaptureOnlyResultV1(terminalResult(), expected, { now: () => NOW + 60_001 }))
      .toThrow("public_audit_capture_only_result_invalid");
  });
});

function request(deadlineAt = NOW + 60_000): PublicAuditCaptureOnlyRequestV1 {
  return {
    protocolVersion: 1,
    kind: "public_audit_capture",
    ...IDENTITY,
    targetUrl: "https://example.org/",
    deadlineAt,
  };
}

function parseRequest(): PublicAuditCaptureOnlyRequestV1 {
  return parsePublicAuditCaptureOnlyRequestV1(request(), { now: () => NOW });
}

function terminalResult() {
  return {
    protocolVersion: 1,
    kind: "result",
    analysisId: IDENTITY.analysisId,
    runId: IDENTITY.runId,
    requestId: IDENTITY.requestId,
    requestedHostname: IDENTITY.requestedHostname,
    captureResult: {
      contractVersion: 1,
      analysisId: IDENTITY.analysisId,
      runId: IDENTITY.runId,
      requestId: IDENTITY.requestId,
      requestedHostname: IDENTITY.requestedHostname,
      deterministicFacts: incompleteFacts(),
      captureComplete: false,
      captureCauseCode: "capture_observation_incomplete",
    },
  };
}

function incompleteFacts() {
  const causes = {
    network: "http_metadata_unavailable",
    dns: "dns_metadata_unavailable",
    tls: "tls_metadata_unavailable",
    headers: "headers_metadata_unavailable",
  } as const;
  return {
    contractVersion: 1 as const,
    requestId: IDENTITY.requestId,
    requestedHostname: IDENTITY.requestedHostname,
    captureComplete: false,
    captureCauseCode: "capture_observation_incomplete" as const,
    phases: PUBLIC_AUDIT_CAPTURE_PHASES_V1.map((phase) => ({
      phase,
      checkpoints: (phase === "before_consent"
        ? [{ branch: "reject" as const, checkpoint: "initial" as const }, { branch: "accept_withdraw" as const, checkpoint: "initial" as const }]
        : PUBLIC_AUDIT_CAPTURE_EXPECTED_CHECKPOINTS_V1[phase].map((checkpoint) => ({
            branch: phase === "rejected" ? "reject" as const : "accept_withdraw" as const, checkpoint,
          }))).map(({ branch, checkpoint }) => ({
        branch,
        checkpoint,
        status: "incomplete" as const,
        observedAt: null,
        causeCode: "capture_observation_incomplete" as const,
      })),
      sources: { network: "incomplete" as const, dns: "incomplete" as const, tls: "incomplete" as const, headers: "incomplete" as const },
      causes,
      events: [],
      dnsResolutions: [],
    })),
    tlsConnections: [],
  };
}
