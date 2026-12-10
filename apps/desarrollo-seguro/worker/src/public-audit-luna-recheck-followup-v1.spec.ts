import { describe, expect, it, vi } from "vitest";
import { PUBLIC_AUDIT_SOURCES_V2 } from "@desarrolloseguro/core";
import type { PublicAuditLunaResponseV1 } from "@desarrolloseguro/core";
import type { PublicAuditLunaRecheckResultV1 } from "./public-audit-luna-recheck-tool-v1.js";
import { createPublicAuditLunaRecheckFollowupV1 } from "./public-audit-luna-recheck-followup-v1.js";

const response = (toolRequest: PublicAuditLunaResponseV1["toolRequest"] = null) => ({
  policyVersion: "public-audit-luna-response-v1" as const, findings: [], toolRequest,
});

const run = () => ({
  policyVersion: "public-audit-run-v1", runId: "123e4567-e89b-42d3-a456-426614174000",
  hostname: "example.org", finalHostname: "example.org", profileVersion: "public-profile-1",
  deterministicRulesVersion: "rules-1", lunaModelVersion: "luna-production-1",
  startedAt: "2026-12-09T10:00:00.000Z", completedAt: "2026-12-09T10:02:00.000Z", status: "incomplete",
  redirectChain: [], stages: [
    { stage: "target_resolution", state: "complete" }, { stage: "navigation", state: "complete" },
    { stage: "capture", state: "complete" }, { stage: "consent", state: "complete" },
    { stage: "deterministic_checks", state: "complete" }, { stage: "luna_analysis", state: "complete" },
    { stage: "persistence", state: "complete" },
  ],
  consentStates: { before_consent: "observed", rejected: "observed", accepted: "observed", withdrawn: "unavailable" },
  sources: [{ sourceRef: "es-lssi", version: "es-lssi-v1" }], observations: [],
  coverage: {
    observedControlIds: [], unobserved: [{ controlId: "DS-HDR-01", stage: "deterministic_checks", causeCode: "not_run" }],
    essentialObservationStatus: "incomplete",
  },
});

const requested = response({ kind: "recheck_control", controlId: "DS-HDR-01", hostname: "example.org", phase: "before_consent" });
const rechecked = {
  status: "rechecked" as const, controlId: "DS-HDR-01" as const, hostname: "example.org",
  phase: "before_consent" as const, evidence: { finalScheme: "https", hsts: true },
  requestsCount: 1, bytesCount: 128, causeCode: null,
};

function makeTool(result: PublicAuditLunaRecheckResultV1 = rechecked) {
  return { execute: vi.fn().mockResolvedValue(result) };
}

describe("public audit Luna recheck followup v1", () => {
  it("performs one initial analysis and no recheck when no action is requested", async () => {
    const analyze = vi.fn().mockResolvedValue(response());
    const recheckTool = makeTool();
    const flow = createPublicAuditLunaRecheckFollowupV1({ analyze, recheckTool });

    await expect(flow.execute(run(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .resolves.toMatchObject({ initialResponse: response(), finalResponse: null, recheckStatus: "no_request" });
    expect(analyze).toHaveBeenCalledOnce();
    expect(recheckTool.execute).not.toHaveBeenCalled();
  });

  it("does one fixed recheck and one terminal analysis with its result", async () => {
    const final = response({ kind: "retrieve_registered_source", sourceRef: "es-lssi", version: "es-lssi-v1" });
    const analyze = vi.fn().mockResolvedValueOnce(requested).mockResolvedValueOnce(final);
    const recheckTool = makeTool();
    const flow = createPublicAuditLunaRecheckFollowupV1({ analyze, recheckTool });
    const signal = new AbortController().signal;

    await expect(flow.execute(run(), PUBLIC_AUDIT_SOURCES_V2, signal)).resolves.toMatchObject({
      initialResponse: requested, finalResponse: final, recheckStatus: "rechecked",
    });
    expect(recheckTool.execute).toHaveBeenCalledOnce();
    expect(recheckTool.execute).toHaveBeenCalledWith(requested, run(), PUBLIC_AUDIT_SOURCES_V2, signal);
    expect(analyze).toHaveBeenCalledTimes(2);
    expect(analyze.mock.calls[1]?.[2]).toMatchObject({ signal, recheck: rechecked });
  });

  it("does not run another action requested by the final Luna response", async () => {
    const final = response({ kind: "recheck_control", controlId: "DS-HDR-01", hostname: "example.org", phase: "before_consent" });
    const analyze = vi.fn().mockResolvedValueOnce(requested).mockResolvedValueOnce(final);
    const recheckTool = makeTool();
    const flow = createPublicAuditLunaRecheckFollowupV1({ analyze, recheckTool });

    const result = await flow.execute(run(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal);

    expect(result.finalResponse).toEqual(final);
    expect(analyze).toHaveBeenCalledTimes(2);
    expect(recheckTool.execute).toHaveBeenCalledOnce();
  });

  it("leaves source and visual requests to their own restricted flows", async () => {
    for (const toolRequest of [
      { kind: "retrieve_registered_source", sourceRef: "es-lssi", version: "es-lssi-v1" },
      { kind: "inspect_consent_ui" },
    ] as const) {
      const analyze = vi.fn().mockResolvedValue(response(toolRequest));
      const recheckTool = makeTool();
      const flow = createPublicAuditLunaRecheckFollowupV1({ analyze, recheckTool });

      await expect(flow.execute(run(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
        .resolves.toMatchObject({ recheckStatus: "unsupported_request", finalResponse: null });
      expect(analyze).toHaveBeenCalledOnce();
      expect(recheckTool.execute).not.toHaveBeenCalled();
    }
  });

  it.each([
    ["unavailable", { status: "unavailable", controlId: "DS-HDR-01", hostname: "example.org", phase: "before_consent", causeCode: "connection_failed" }],
    ["unsupported_request", { status: "unsupported_request" }],
  ] as const)("does not make a followup call for a %s result", async (_label, result) => {
    const analyze = vi.fn().mockResolvedValue(requested);
    const recheckTool = makeTool(result);
    const flow = createPublicAuditLunaRecheckFollowupV1({ analyze, recheckTool });

    await flow.execute(run(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal);

    expect(analyze).toHaveBeenCalledOnce();
    expect(recheckTool.execute).toHaveBeenCalledOnce();
  });

  it("does not call Luna again after a recheck error or cancellation", async () => {
    const analyze = vi.fn().mockResolvedValue(requested);
    const recheckTool = { execute: vi.fn().mockRejectedValue(new Error("private error")) };
    const flow = createPublicAuditLunaRecheckFollowupV1({ analyze, recheckTool });

    await expect(flow.execute(run(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal)).rejects.toThrow();
    expect(analyze).toHaveBeenCalledOnce();

    const cancelled = new AbortController();
    cancelled.abort();
    await expect(flow.execute(run(), PUBLIC_AUDIT_SOURCES_V2, cancelled.signal)).rejects.toThrow("cancelled");

    const cancellationDuringRecheck = vi.fn().mockResolvedValueOnce(requested).mockResolvedValueOnce(response());
    const cancelledRecheck = makeTool({ status: "cancelled" });
    await expect(createPublicAuditLunaRecheckFollowupV1({ analyze: cancellationDuringRecheck, recheckTool: cancelledRecheck })
      .execute(run(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .resolves.toMatchObject({ recheckStatus: "cancelled", finalResponse: null });
    expect(cancellationDuringRecheck).toHaveBeenCalledOnce();

    const failingFollowup = vi.fn().mockResolvedValueOnce(requested).mockRejectedValueOnce(new Error("provider error"));
    await expect(createPublicAuditLunaRecheckFollowupV1({ analyze: failingFollowup, recheckTool: makeTool() })
      .execute(run(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal)).rejects.toThrow("provider error");
    expect(failingFollowup).toHaveBeenCalledTimes(2);
  });
});
