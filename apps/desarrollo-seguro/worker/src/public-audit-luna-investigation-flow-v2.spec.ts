import { describe, expect, it, vi } from "vitest";
import type { PublicAuditLunaAdvisoryV2, PublicAuditLunaInputV2 } from "@desarrolloseguro/core";
import { createPublicAuditLunaInvestigationFlowV2 } from "./public-audit-luna-investigation-flow-v2.js";

const manifest = { policyVersion: "public-audit-luna-input-v2", capabilities: { mode: "text_only", vision: "disabled" },
  run: { runId: "123e4567-e89b-42d3-a456-426614174220", hostname: "example.org", finalHostname: "example.org",
    profileVersion: "public-audit-v1", deterministicRulesVersion: "public-deterministic-rules-v1", status: "complete",
    consentStates: { before_consent: "observed", rejected: "observed", accepted: "observed", withdrawn: "observed" },
    observations: [], coverage: { essentialObservationStatus: "complete", unobservedCount: 0, disabledTools: ["inspect_consent_ui"] } },
  evidence: [{ evidenceRef: "123e4567-e89b-42d3-a456-426614174222", kind: "http", phase: "rejected",
    observedAt: "2026-12-11T10:00:00.000Z", branch: "reject", checkpoint: "after_action", hostname: "example.org",
    scheme: "https", resourceType: "document", responseOutcome: "completed", statusCode: 200, transition: "initial",
    toHostname: null, toScheme: null, initiator: null }],
  sources: [{ sourceRef: "es-lssi", version: "es-lssi-v1", kind: "legal_primary", jurisdiction: "ES" }] } as unknown as PublicAuditLunaInputV2;
const candidate: PublicAuditLunaAdvisoryV2 = { policyVersion: "public-audit-luna-advisory-v2",
  terminal: { kind: "candidate_report", state: "complete", reasonCode: "analysis_complete", candidates: [] } };
const sourceRequest: PublicAuditLunaAdvisoryV2 = { policyVersion: "public-audit-luna-advisory-v2",
  terminal: { kind: "request_registered_source", sourceRef: "es-lssi", version: "es-lssi-v1",
    evidenceRefs: [manifest.evidence[0]!.evidenceRef] } };
const recheckRequest: PublicAuditLunaAdvisoryV2 = { policyVersion: "public-audit-luna-advisory-v2",
  terminal: { kind: "request_recheck", controlId: "DS-HDR-01", hostname: "example.org", phase: "rejected",
    evidenceRefs: [manifest.evidence[0]!.evidenceRef] } };
const signal = () => new AbortController().signal;

function makeFlow(first: PublicAuditLunaAdvisoryV2, brokerStatus: "available" | "unavailable" | "cancelled" = "available") {
  const analyze = vi.fn().mockResolvedValueOnce(first).mockResolvedValue(candidate);
  const sourceBroker = { execute: vi.fn().mockResolvedValue({ status: brokerStatus, followup: { any: "source" } }) };
  const recheckBroker = { execute: vi.fn().mockResolvedValue({ status: brokerStatus, followup: { any: "recheck" } }) };
  return { flow: createPublicAuditLunaInvestigationFlowV2({ analyze, sourceBroker, recheckBroker }), analyze, sourceBroker, recheckBroker };
}

describe("public audit Luna investigation flow V2", () => {
  it("returns a terminal initial advisory without invoking any broker or making a second call", async () => {
    const { flow, analyze, sourceBroker, recheckBroker } = makeFlow(candidate);
    await expect(flow.execute(manifest, signal())).resolves.toMatchObject({ action: "no_request", requestPending: false });
    expect(analyze).toHaveBeenCalledTimes(1);
    expect(sourceBroker.execute).not.toHaveBeenCalled();
    expect(recheckBroker.execute).not.toHaveBeenCalled();
  });

  it("dispatches only the requested source and performs one final analysis", async () => {
    const { flow, analyze, sourceBroker, recheckBroker } = makeFlow(sourceRequest);
    await expect(flow.execute(manifest, signal())).resolves.toMatchObject({
      action: "registered_source", followupStatus: "available", requestPending: false, finalAdvisory: candidate,
    });
    expect(sourceBroker.execute).toHaveBeenCalledWith(sourceRequest.terminal, manifest, expect.any(AbortSignal));
    expect(recheckBroker.execute).not.toHaveBeenCalled();
    expect(analyze).toHaveBeenCalledTimes(2);
    expect(analyze.mock.calls[1]?.[1]).toMatchObject({ followup: { any: "source" } });
  });

  it("dispatches only the requested recheck", async () => {
    const { flow, sourceBroker, recheckBroker } = makeFlow(recheckRequest);
    await expect(flow.execute(manifest, signal())).resolves.toMatchObject({ action: "recheck", followupStatus: "available" });
    expect(recheckBroker.execute).toHaveBeenCalledTimes(1);
    expect(sourceBroker.execute).not.toHaveBeenCalled();
  });

  it("does not make a follow-up model call when the broker has no safe result", async () => {
    const { flow, analyze, sourceBroker } = makeFlow(sourceRequest, "unavailable");
    await expect(flow.execute(manifest, signal())).resolves.toMatchObject({
      action: "registered_source", followupStatus: "unavailable", requestPending: true, finalAdvisory: null,
    });
    expect(sourceBroker.execute).toHaveBeenCalledTimes(1);
    expect(analyze).toHaveBeenCalledTimes(1);
  });

  it("stops after cancellation and never dispatches a terminal follow-up request", async () => {
    const controller = new AbortController();
    const { flow, analyze, sourceBroker } = makeFlow(sourceRequest);
    sourceBroker.execute.mockImplementation(async () => { controller.abort(); return { status: "available", followup: {} }; });
    await expect(flow.execute(manifest, controller.signal)).resolves.toMatchObject({ action: "cancelled", followupStatus: "cancelled" });
    expect(analyze).toHaveBeenCalledTimes(1);

    const terminalFlow = makeFlow(sourceRequest);
    terminalFlow.analyze.mockResolvedValueOnce(sourceRequest).mockResolvedValue(recheckRequest);
    const result = await terminalFlow.flow.execute(manifest, signal());
    expect(result.requestPending).toBe(true);
    expect(terminalFlow.sourceBroker.execute).toHaveBeenCalledTimes(1);
    expect(terminalFlow.recheckBroker.execute).not.toHaveBeenCalled();
    expect(terminalFlow.analyze).toHaveBeenCalledTimes(2);
  });
});
