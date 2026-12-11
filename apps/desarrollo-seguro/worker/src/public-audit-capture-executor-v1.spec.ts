import { describe, expect, it } from "vitest";
import {
  parsePublicAuditCaptureRequestV1,
  parsePublicAuditCaptureResponseV1,
  serializePublicAuditCaptureResponseV1,
  type PublicAuditCaptureResponseV1,
} from "./public-audit-capture-executor-v1.js";

const request = {
  protocolVersion: 1,
  requestId: "123e4567-e89b-42d3-a456-426614174000",
  hostname: "example.org",
  targetUrl: "https://example.org/privacy",
} as const;

describe("public audit capture executor v1 protocol", () => {
  it("requires and preserves the exact validated target URL", () => {
    expect(parsePublicAuditCaptureRequestV1(request)).toEqual(request);
    expect(() => parsePublicAuditCaptureRequestV1({ ...request, targetUrl: undefined }))
      .toThrow("public_audit_capture_request_invalid");
  });

  it.each([
    { ...request, targetUrl: "https://example.org/?token=secret" },
    { ...request, authorization: "Bearer secret" },
    { ...request, hostname: "https://example.org/path" },
    { ...request, requestId: "not-a-uuid" },
    { ...request, protocolVersion: 2 },
    { ...request, extra: true },
    null,
  ])("rejects unsafe or unknown request fields: %o", (value) => {
    expect(() => parsePublicAuditCaptureRequestV1(value)).toThrow("public_audit_capture_request_invalid");
  });

  it("parses a capture result without allowing the executor to complete Luna or persistence", () => {
    const response = responseFixture();

    expect(parsePublicAuditCaptureResponseV1(response, request)).toEqual(response);
    expect(parsePublicAuditCaptureResponseV1(response, request).run.status).toBe("incomplete");
    expect(parsePublicAuditCaptureResponseV1(response, request).run.lunaModelVersion).toBeNull();
  });

  it.each([
    (response: PublicAuditCaptureResponseV1) => ({ ...response, requestId: "523e4567-e89b-42d3-a456-426614174000" }),
    (response: PublicAuditCaptureResponseV1) => ({ ...response, hostname: "other.example" }),
    (response: PublicAuditCaptureResponseV1) => ({ ...response, captureStatus: "unknown" }),
    (response: PublicAuditCaptureResponseV1) => ({ ...response, causeCode: "arbitrary_secret" }),
    (response: PublicAuditCaptureResponseV1) => ({ ...response, rawBody: "private-canary" }),
    (response: PublicAuditCaptureResponseV1) => ({ ...response, run: { ...response.run, lunaModelVersion: "gpt-6-luna" } }),
    (response: PublicAuditCaptureResponseV1) => ({ ...response, run: { ...response.run, status: "complete" } }),
  ])("rejects mismatched, malformed, or overbroad response data", (mutate) => {
    expect(() => parsePublicAuditCaptureResponseV1(mutate(responseFixture()), request))
      .toThrow("public_audit_capture_response_invalid");
  });

  it("requires a stage failure and a stable cause for failed capture", () => {
    const response = responseFixture();
    response.captureStatus = "failed";
    response.causeCode = "capture_navigation_failed";
    response.run.status = "failed";
    response.run.stages[1] = { stage: "navigation", state: "failed", causeCode: "navigation_failed" };

    expect(parsePublicAuditCaptureResponseV1(response, request).captureStatus).toBe("failed");
  });

  it("serializes only the validated protocol envelope as one bounded JSON line", () => {
    const serialized = serializePublicAuditCaptureResponseV1(responseFixture(), request);

    expect(serialized.endsWith("\n")).toBe(true);
    expect(Buffer.byteLength(serialized, "utf8")).toBeLessThanOrEqual(1024 * 1024);
    expect(JSON.parse(serialized)).toEqual(responseFixture());
    expect(serialized).not.toContain("private-canary");
  });

  it("rejects a valid but oversized capture projection before writing stdout", () => {
    const response = responseFixture();
    const refs = Array.from({ length: 10 }, (_, index) => `evidence-${index}-${"a".repeat(110)}`);
    response.run.coverage.observedControlIds = ["DS-PRIV-01"];
    response.run.observations = Array.from({ length: 2_000 }, () => ({
      controlId: "DS-PRIV-01",
      phase: "before_consent",
      observedAt: response.run.startedAt,
      outcome: "not_observed",
      severity: "none",
      certainty: "insufficient",
      summaryCode: "capture_not_observed",
      evidenceRefs: refs,
      sourceRefs: [],
    }));

    expect(() => serializePublicAuditCaptureResponseV1(response, request))
      .toThrow("public_audit_capture_response_too_large");
  });
});

function responseFixture(): PublicAuditCaptureResponseV1 {
  return {
    protocolVersion: 1,
    requestId: request.requestId,
    hostname: request.hostname,
    captureStatus: "complete",
    causeCode: null,
    consentUiCapture: {
      status: "complete",
      causeCode: null,
      phase: "before_consent",
      viewport: { width: 1280, height: 800 },
      screenshotBase64: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString("base64"),
      nodes: [],
    },
    run: {
      policyVersion: "public-audit-run-v1",
      runId: request.requestId,
      hostname: request.hostname,
      finalHostname: request.hostname,
      profileVersion: "public-profile-1",
      deterministicRulesVersion: "rules-1",
      lunaModelVersion: null,
      startedAt: "2026-12-09T10:00:00.000Z",
      completedAt: "2026-12-09T10:02:00.000Z",
      status: "incomplete",
      redirectChain: [],
      stages: [
        { stage: "target_resolution", state: "complete" },
        { stage: "navigation", state: "complete" },
        { stage: "capture", state: "complete" },
        { stage: "consent", state: "incomplete", causeCode: "consent_control_missing" },
        { stage: "deterministic_checks", state: "skipped", causeCode: "not_run" },
        { stage: "luna_analysis", state: "skipped", causeCode: "not_run" },
        { stage: "persistence", state: "skipped", causeCode: "not_run" },
      ],
      consentStates: {
        before_consent: "observed",
        rejected: "unavailable",
        accepted: "unavailable",
        withdrawn: "unavailable",
      },
      sources: [],
      observations: [],
      coverage: {
        observedControlIds: [],
        unobserved: [{ controlId: "DS-CONSENT-01", stage: "consent", causeCode: "consent_control_missing" }],
        essentialObservationStatus: "incomplete",
      },
    },
  };
}
