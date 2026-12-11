import { describe, expect, it, vi } from "vitest";
import { PUBLIC_AUDIT_SOURCES_V2 } from "@desarrolloseguro/core";
import type { PublicAuditCaptureSessionSnapshotV1 } from "./public-audit-capture-session-protocol-v1.js";
import type { PublicAuditCaptureDuplexProcessV1 } from "./public-audit-capture-duplex-process-v1.js";
import { publicAuditCaptureSessionWorkerRuntimeV1 } from "./public-audit-capture-session-worker-runtime-v1.js";
import { createPublicAuditLiveSessionConsentDecisionV1 } from "./public-audit-live-session-consent-decision-v1.js";

const run = () => ({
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
  consentStates: { before_consent: "observed", rejected: "unavailable", accepted: "unavailable", withdrawn: "unavailable" },
  sources: [{ sourceRef: "es-lssi", version: "es-lssi-v1" }],
  observations: [],
  coverage: { observedControlIds: [], unobserved: [{ controlId: "DS-DNS-01", stage: "target_resolution", causeCode: "resolver_timeout" }], essentialObservationStatus: "incomplete" },
});

const snapshot = (): PublicAuditCaptureSessionSnapshotV1 => ({
  protocolVersion: 1,
  kind: "snapshot",
  requestId: run().runId,
  turnId: 1,
  snapshotId: "123e4567-e89b-42d3-a456-426614174002",
  phase: "before_consent" as const,
  navigation: {
    status: "complete" as const,
    causeCode: null,
    hostname: "example.org",
    finalHostname: "example.org",
    redirectChain: [],
    timeline: { events: [], complete: true, causeCode: null },
  },
  consentUi: {
    status: "complete" as const,
    causeCode: null,
    phase: "before_consent" as const,
    viewport: { width: 1440, height: 900 },
    screenshotBase64: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString("base64"),
    nodes: [
      { role: "button", text: "Reject optional cookies", states: { disabled: false } },
      { role: "button", text: "Accept all cookies", states: { disabled: false } },
    ],
  },
});

const interpretation = {
  policyVersion: "public-audit-consent-ui-interpretation-v1",
  bannerPresence: "visible",
  certainty: "confirmed",
  controls: [{ intent: "reject_optional", role: "button", label: "Reject optional cookies", nodeIndex: 0, certainty: "confirmed" }],
};

describe("public audit live session consent decision v1", () => {
  it("uses the validated live snapshot once and authorizes only its exact rejection node", async () => {
    const interpret = vi.fn().mockResolvedValue(interpretation);
    const decision = createPublicAuditLiveSessionConsentDecisionV1({ interpret });
    const response = {
      policyVersion: "public-audit-luna-response-v1",
      findings: [],
      toolRequest: { kind: "inspect_consent_ui" },
    };

    await expect(decision.execute({
      responseInput: response,
      runInput: run(),
      registry: PUBLIC_AUDIT_SOURCES_V2,
      snapshot: snapshot(),
      signal: new AbortController().signal,
    })).resolves.toEqual({
      status: "authorized",
      action: { kind: "reject", selection: { intent: "reject_optional", role: "button", label: "Reject optional cookies", nodeIndex: 0 } },
    });
    expect(interpret).toHaveBeenCalledOnce();
    expect(interpret.mock.calls[0]?.[0]).toMatchObject({
      phase: "before_consent",
      screenshot: expect.any(Uint8Array),
      nodes: [{ role: "button", text: "Reject optional cookies" }, { role: "button", text: "Accept all cookies" }],
    });
  });

  it("authorizes the accept-all branch only when the caller requests acceptance", async () => {
    const acceptInterpretation = {
      ...interpretation,
      controls: [{ intent: "accept_all", role: "button", label: "Accept all cookies", nodeIndex: 1, certainty: "confirmed" }],
    };
    const decision = createPublicAuditLiveSessionConsentDecisionV1({ interpret: vi.fn().mockResolvedValue(acceptInterpretation) });
    await expect(decision.execute({
      responseInput: { policyVersion: "public-audit-luna-response-v1", findings: [], toolRequest: { kind: "inspect_consent_ui" } },
      runInput: run(), registry: PUBLIC_AUDIT_SOURCES_V2, snapshot: snapshot(), actionKind: "accept",
      signal: new AbortController().signal,
    })).resolves.toEqual({
      status: "authorized",
      action: { kind: "accept", selection: { intent: "accept_all", role: "button", label: "Accept all cookies", nodeIndex: 1 } },
    });
  });

  it("completes the isolated session callback handoff without a second navigation capture", async () => {
    const interpret = vi.fn().mockResolvedValue(interpretation);
    const decision = createPublicAuditLiveSessionConsentDecisionV1({ interpret });
    const currentSnapshot = snapshot();
    const rejectedSnapshot: PublicAuditCaptureSessionSnapshotV1 = {
      ...currentSnapshot,
      turnId: 2,
      snapshotId: "123e4567-e89b-42d3-a456-426614174003",
      phase: "rejected",
      consentUi: { ...currentSnapshot.consentUi, phase: "rejected" },
    };
    const frames = [JSON.stringify(currentSnapshot), JSON.stringify({
      protocolVersion: 1,
      kind: "result",
      requestId: run().runId,
      turnId: 2,
      status: "applied",
      phase: "rejected",
      causeCode: null,
      snapshot: rejectedSnapshot,
    })];
    const sentLines: string[] = [];
    const duplex = {
      sendLine: vi.fn(async (line: string) => { sentLines.push(line); }),
      receiveLine: vi.fn(async () => frames.shift() ?? ""),
      close: vi.fn(async () => undefined),
      terminate: vi.fn(async () => undefined),
    } satisfies PublicAuditCaptureDuplexProcessV1;

    const result = await publicAuditCaptureSessionWorkerRuntimeV1({
      configuration: {
        runId: run().runId,
        hostname: "example.org",
        targetUrl: "https://example.org/privacy",
        dockerBinary: "/usr/bin/docker",
        dockerSocketPath: "/var/run/docker.sock",
        egressNetwork: "public-egress",
        captureImage: `registry.example/worker@sha256:${"a".repeat(64)}`,
        proxyImage: `registry.example/proxy@sha256:${"b".repeat(64)}`,
      },
      runDocker: async (_binary, args) => args[0] === "logs" ? '{"event":"privacy_proxy_ready"}' : "",
      openDuplex: async () => duplex,
      chooseAction: async (liveSnapshot) => {
        const choice = await decision.execute({
          responseInput: { policyVersion: "public-audit-luna-response-v1", findings: [], toolRequest: { kind: "inspect_consent_ui" } },
          runInput: run(),
          registry: PUBLIC_AUDIT_SOURCES_V2,
          snapshot: liveSnapshot,
          signal: new AbortController().signal,
        });
        return choice.status === "authorized" ? choice.action : null;
      },
    });

    expect(result.action).toMatchObject({ status: "applied", snapshot: { phase: "rejected" } });
    expect(interpret).toHaveBeenCalledOnce();
    expect(sentLines.map((line) => JSON.parse(line).kind)).toEqual(["start", "reject"]);
  });

  it("does not ask Luna to inspect a different tool request", async () => {
    const interpret = vi.fn();
    const decision = createPublicAuditLiveSessionConsentDecisionV1({ interpret });
    await expect(decision.execute({
      responseInput: { policyVersion: "public-audit-luna-response-v1", findings: [], toolRequest: null },
      runInput: run(), registry: PUBLIC_AUDIT_SOURCES_V2, snapshot: snapshot(), signal: new AbortController().signal,
    })).resolves.toEqual({ status: "no_request" });
    expect(interpret).not.toHaveBeenCalled();
  });

  it("fails closed for mismatched, incomplete, uncertain, or cancelled snapshots", async () => {
    const interpret = vi.fn().mockResolvedValue(interpretation);
    const decision = createPublicAuditLiveSessionConsentDecisionV1({ interpret });
    const response = { policyVersion: "public-audit-luna-response-v1", findings: [], toolRequest: { kind: "inspect_consent_ui" } };
    const args = { responseInput: response, runInput: run(), registry: PUBLIC_AUDIT_SOURCES_V2,
      snapshot: snapshot(), signal: new AbortController().signal };

    await expect(decision.execute({ ...args, snapshot: { ...snapshot(), requestId: "other-run" } }))
      .resolves.toMatchObject({ status: "not_authorized", causeCode: "session_snapshot_mismatch" });
    await expect(decision.execute({ ...args, snapshot: { ...snapshot(), consentUi: {
      ...snapshot().consentUi, status: "incomplete", causeCode: "capture_budget_exceeded", screenshotBase64: null,
    } } })).resolves.toMatchObject({ status: "capture_incomplete" });
    await expect(decision.execute({ ...args, snapshot: { ...snapshot(), navigation: {
      ...snapshot().navigation, status: "incomplete", causeCode: "capture_navigation_failed",
      timeline: { events: [], complete: false, causeCode: "network_metadata_unavailable" },
    } } })).resolves.toEqual({ status: "capture_incomplete", causeCode: "capture_navigation_failed" });
    const controller = new AbortController();
    controller.abort();
    await expect(decision.execute({ ...args, signal: controller.signal })).resolves.toEqual({ status: "cancelled" });
    expect(interpret).not.toHaveBeenCalled();
  });

  it("does not authorize an uncertain interpretation and returns no capture bytes", async () => {
    const interpret = vi.fn().mockResolvedValue({ ...interpretation, certainty: "uncertain" });
    const decision = createPublicAuditLiveSessionConsentDecisionV1({ interpret });
    const result = await decision.execute({
      responseInput: { policyVersion: "public-audit-luna-response-v1", findings: [], toolRequest: { kind: "inspect_consent_ui" } },
      runInput: run(), registry: PUBLIC_AUDIT_SOURCES_V2, snapshot: snapshot(), signal: new AbortController().signal,
    });
    expect(result).toMatchObject({ status: "not_authorized", causeCode: "consent_banner_not_confirmed" });
    expect(JSON.stringify(result)).not.toContain("screenshot");
    expect(JSON.stringify(result)).not.toContain("Reject optional cookies");
  });
});
