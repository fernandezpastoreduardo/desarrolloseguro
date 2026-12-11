import { describe, expect, it, vi } from "vitest";
import type { PublicAuditConsentUiInterpretationV1 } from "@desarrolloseguro/core";
import { createPublicAuditLunaAcceptedConsentInspectionV1 } from "./public-audit-luna-accepted-consent-inspection-v1.js";
import type { PublicAuditCaptureSessionSnapshotV1 } from "./public-audit-capture-session-protocol-v1.js";

const request = {
  protocolVersion: 1 as const,
  requestId: "123e4567-e89b-42d3-a456-426614174000",
  hostname: "example.org",
  targetUrl: "https://example.org/privacy",
};
const screenshotBase64 = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString("base64");
const snapshot: PublicAuditCaptureSessionSnapshotV1 = {
  protocolVersion: 1,
  kind: "snapshot",
  requestId: request.requestId,
  turnId: 3,
  snapshotId: "123e4567-e89b-42d3-a456-426614174003",
  phase: "accepted",
  navigation: {
    status: "complete",
    causeCode: null,
    hostname: "example.org",
    finalHostname: "example.org",
    redirectChain: [],
    timeline: { events: [], complete: true, causeCode: null },
  },
  consentUi: {
    status: "complete",
    causeCode: null,
    phase: "accepted",
    viewport: { width: 1280, height: 800 },
    screenshotBase64,
    nodes: [{ role: "button", text: "Withdraw consent", states: { disabled: false } }],
  },
};
const interpretation: PublicAuditConsentUiInterpretationV1 = {
  policyVersion: "public-audit-consent-ui-interpretation-v1",
  bannerPresence: "visible",
  certainty: "confirmed",
  controls: [{ intent: "withdraw", role: "button", label: "Withdraw consent", nodeIndex: 0, certainty: "confirmed" }],
};

describe("public audit Luna accepted consent inspection v1", () => {
  it("interprets only a complete post-reload accepted capture and returns exact-node controls", async () => {
    const interpret = vi.fn(async () => interpretation);
    const inspection = createPublicAuditLunaAcceptedConsentInspectionV1({ interpret });
    const result = await inspection.execute({ snapshotInput: snapshot, requestInput: request, signal: new AbortController().signal });

    expect(result).toEqual({ status: "inspected", interpretation });
    expect(interpret).toHaveBeenCalledOnce();
    expect(interpret).toHaveBeenCalledWith(expect.objectContaining({ phase: "accepted", screenshot: Buffer.from(screenshotBase64, "base64") }),
      expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });

  it.each([
    ["before consent", { ...snapshot, phase: "before_consent", turnId: 1, consentUi: { ...snapshot.consentUi, phase: "before_consent" } }],
    ["wrong turn", { ...snapshot, turnId: 2 }],
    ["another request", { ...snapshot, requestId: "123e4567-e89b-42d3-a456-426614174099" }],
  ])("rejects %s without calling Luna", async (_label, snapshotInput) => {
    const interpret = vi.fn(async () => interpretation);
    const inspection = createPublicAuditLunaAcceptedConsentInspectionV1({ interpret });
    await expect(inspection.execute({ snapshotInput, requestInput: request, signal: new AbortController().signal }))
      .resolves.toEqual({ status: "snapshot_invalid" });
    expect(interpret).not.toHaveBeenCalled();
  });

  it.each([
    ["navigation", { ...snapshot.navigation, status: "incomplete" as const, causeCode: "capture_timeout" }],
    ["timeline", { ...snapshot.navigation, status: "incomplete" as const, causeCode: "capture_observation_incomplete", timeline: { events: [], complete: false, causeCode: "request_budget_exceeded" } }],
  ])("does not send an incomplete %s capture to Luna", async (_label, navigation) => {
    const interpret = vi.fn(async () => interpretation);
    const inspection = createPublicAuditLunaAcceptedConsentInspectionV1({ interpret });
    await expect(inspection.execute({ snapshotInput: { ...snapshot, navigation }, requestInput: request, signal: new AbortController().signal }))
      .resolves.toMatchObject({ status: "capture_incomplete" });
    expect(interpret).not.toHaveBeenCalled();
  });

  it("preserves a specific incomplete UI cause and never claims withdrawal", async () => {
    const interpret = vi.fn(async () => interpretation);
    const inspection = createPublicAuditLunaAcceptedConsentInspectionV1({ interpret });
    const consentUi = { ...snapshot.consentUi, status: "incomplete" as const, causeCode: "capture_budget_exceeded", screenshotBase64: null };
    await expect(inspection.execute({ snapshotInput: { ...snapshot, consentUi }, requestInput: request, signal: new AbortController().signal }))
      .resolves.toEqual({ status: "capture_incomplete", causeCode: "capture_budget_exceeded" });
    expect(interpret).not.toHaveBeenCalled();
  });

  it("rejects a model control that does not match the captured accessible node", async () => {
    const inspection = createPublicAuditLunaAcceptedConsentInspectionV1({
      interpret: async () => ({ ...interpretation, controls: [{ ...interpretation.controls[0]!, label: "Withdraw all" }] }),
    });
    await expect(inspection.execute({ snapshotInput: snapshot, requestInput: request, signal: new AbortController().signal }))
      .resolves.toEqual({ status: "interpretation_unavailable", causeCode: "response_invalid" });
  });

  it("maps provider failures without leaking their content and discards late results after cancellation", async () => {
    const failed = createPublicAuditLunaAcceptedConsentInspectionV1({
      interpret: async () => { throw new Error("private provider canary"); },
    });
    const failedResult = await failed.execute({ snapshotInput: snapshot, requestInput: request, signal: new AbortController().signal });
    expect(failedResult).toEqual({ status: "interpretation_unavailable", causeCode: "transport" });
    expect(JSON.stringify(failedResult)).not.toContain("private provider canary");

    const controller = new AbortController();
    const cancelled = createPublicAuditLunaAcceptedConsentInspectionV1({
      interpret: async () => { controller.abort(); return interpretation; },
    });
    await expect(cancelled.execute({ snapshotInput: snapshot, requestInput: request, signal: controller.signal }))
      .resolves.toEqual({ status: "cancelled" });
  });
});
