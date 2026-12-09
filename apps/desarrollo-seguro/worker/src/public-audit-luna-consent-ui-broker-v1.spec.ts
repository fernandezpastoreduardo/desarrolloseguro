import { describe, expect, it, vi } from "vitest";
import { PUBLIC_AUDIT_SOURCES_V2 } from "@desarrolloseguro/core";
import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import { createPublicAuditLunaConsentUiBrokerV1 } from "./public-audit-luna-consent-ui-broker-v1.js";

const validRun = () => ({
  policyVersion: "public-audit-run-v1",
  runId: "123e4567-e89b-42d3-a456-426614174000",
  hostname: "example.org",
  finalHostname: "example.org",
  profileVersion: "public-profile-1",
  deterministicRulesVersion: "rules-1",
  lunaModelVersion: "luna-production-1",
  startedAt: "2026-12-09T10:00:00.000Z",
  completedAt: "2026-12-09T10:02:00.000Z",
  status: "incomplete",
  redirectChain: [],
  stages: [
    { stage: "target_resolution", state: "complete" },
    { stage: "navigation", state: "complete" },
    { stage: "capture", state: "complete" },
    { stage: "consent", state: "complete" },
    { stage: "deterministic_checks", state: "complete" },
    { stage: "luna_analysis", state: "complete" },
    { stage: "persistence", state: "complete" },
  ],
  consentStates: {
    before_consent: "observed",
    rejected: "observed",
    accepted: "observed",
    withdrawn: "unavailable",
  },
  sources: [{ sourceRef: "es-lssi", version: "es-lssi-v1" }],
  observations: [{
    controlId: "DS-HDR-01",
    phase: "before_consent",
    observedAt: "2026-12-09T10:00:10.000Z",
    outcome: "fail",
    severity: "moderate",
    certainty: "confirmed",
    summaryCode: "header_missing",
    evidenceRefs: ["evidence:headers-01"],
    sourceRefs: ["es-lssi"],
  }],
  coverage: {
    observedControlIds: ["DS-HDR-01"],
    unobserved: [{ controlId: "DS-DNS-01", stage: "deterministic_checks", causeCode: "resolver_timeout" }],
    essentialObservationStatus: "incomplete",
  },
});

const inspectResponse = {
  policyVersion: "public-audit-luna-response-v1",
  findings: [],
  toolRequest: { kind: "inspect_consent_ui" },
};

const sourceResponse = {
  policyVersion: "public-audit-luna-response-v1",
  findings: [],
  toolRequest: { kind: "retrieve_registered_source", sourceRef: "es-lssi", version: "es-lssi-v1" },
};

const capture: PublicAuditConsentUiCaptureV1 = {
  status: "complete",
  causeCode: null,
  phase: "before_consent",
  viewport: { width: 1280, height: 800 },
  screenshot: new Uint8Array([137, 80, 78, 71]),
  nodes: [{ role: "dialog", text: "Cookie choices", states: {} }],
};

describe("public audit Luna consent UI broker v1", () => {
  it("returns no request without asking for a capture", async () => {
    const captureConsentUi = vi.fn().mockResolvedValue(capture);
    const broker = createPublicAuditLunaConsentUiBrokerV1({ captureConsentUi });
    await expect(broker.execute({ ...inspectResponse, toolRequest: null }, validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .resolves.toEqual({ status: "no_request" });
    expect(captureConsentUi).not.toHaveBeenCalled();
  });

  it("requests only a fixed-phase capture bound to the validated run", async () => {
    const captureConsentUi = vi.fn().mockResolvedValue(capture);
    const broker = createPublicAuditLunaConsentUiBrokerV1({ captureConsentUi });
    const controller = new AbortController();

    await expect(broker.execute(inspectResponse, validRun(), PUBLIC_AUDIT_SOURCES_V2, controller.signal))
      .resolves.toEqual({ status: "consent_ui_captured", capture });
    expect(captureConsentUi).toHaveBeenCalledOnce();
    expect(captureConsentUi).toHaveBeenCalledWith({
      runId: "123e4567-e89b-42d3-a456-426614174000",
      phase: "before_consent",
      signal: controller.signal,
    });
  });

  it("keeps incomplete capture status and cause visible", async () => {
    const incomplete = { ...capture, status: "incomplete" as const, causeCode: "capture_budget_exceeded" as const, screenshot: null };
    const broker = createPublicAuditLunaConsentUiBrokerV1({ captureConsentUi: vi.fn().mockResolvedValue(incomplete) });
    await expect(broker.execute(inspectResponse, validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .resolves.toEqual({ status: "consent_ui_captured", capture: incomplete });
  });

  it("maps a failed capture to an unavailable result without exposing details", async () => {
    const failed = { ...capture, status: "failed" as const, causeCode: "capture_protocol_failed" as const, screenshot: null, nodes: [] };
    const broker = createPublicAuditLunaConsentUiBrokerV1({ captureConsentUi: vi.fn().mockResolvedValue(failed) });
    await expect(broker.execute(inspectResponse, validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .resolves.toEqual({ status: "capture_unavailable" });
  });

  it("does not run capture for source requests", async () => {
    const captureConsentUi = vi.fn().mockResolvedValue(capture);
    const broker = createPublicAuditLunaConsentUiBrokerV1({ captureConsentUi });
    await expect(broker.execute(sourceResponse, validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .resolves.toEqual({ status: "unsupported_request" });
    expect(captureConsentUi).not.toHaveBeenCalled();
  });

  it("honors cancellation before and during capture", async () => {
    const captureConsentUi = vi.fn().mockResolvedValue(capture);
    const broker = createPublicAuditLunaConsentUiBrokerV1({ captureConsentUi });
    const cancelled = new AbortController();
    cancelled.abort();
    await expect(broker.execute(inspectResponse, validRun(), PUBLIC_AUDIT_SOURCES_V2, cancelled.signal))
      .resolves.toEqual({ status: "cancelled" });
    expect(captureConsentUi).not.toHaveBeenCalled();

    const during = new AbortController();
    const cancellingCapture = vi.fn(async () => { during.abort(); return capture; });
    const cancellingBroker = createPublicAuditLunaConsentUiBrokerV1({ captureConsentUi: cancellingCapture });
    await expect(cancellingBroker.execute(inspectResponse, validRun(), PUBLIC_AUDIT_SOURCES_V2, during.signal))
      .resolves.toEqual({ status: "cancelled" });
  });

  it("maps capture failures without exposing thrown details", async () => {
    const broker = createPublicAuditLunaConsentUiBrokerV1({
      captureConsentUi: vi.fn().mockRejectedValue(new Error("https://secret.example/private-path")),
    });
    const result = await broker.execute(inspectResponse, validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal);
    expect(result).toEqual({ status: "capture_unavailable" });
    expect(JSON.stringify(result)).not.toContain("secret.example");
  });

  it("rejects malformed or argument-bearing requests before capture", async () => {
    const captureConsentUi = vi.fn().mockResolvedValue(capture);
    const broker = createPublicAuditLunaConsentUiBrokerV1({ captureConsentUi });
    await expect(broker.execute({ ...inspectResponse, toolRequest: { kind: "inspect_consent_ui", url: "https://evil.example/" } }, validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .rejects.toThrow("public_audit_luna_consent_ui_broker_input_invalid");
    expect(captureConsentUi).not.toHaveBeenCalled();
  });
});
