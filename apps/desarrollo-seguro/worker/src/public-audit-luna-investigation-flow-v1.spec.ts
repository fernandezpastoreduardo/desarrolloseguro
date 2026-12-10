import { describe, expect, it, vi } from "vitest";
import { PUBLIC_AUDIT_SOURCES_V2 } from "@desarrolloseguro/core";
import type { PublicAuditLunaResponseV1 } from "@desarrolloseguro/core";
import type { PublicAuditLunaRecheckResultV1 } from "./public-audit-luna-recheck-tool-v1.js";
import type { PublicAuditLunaSourceToolBrokerResultV1 } from "./public-audit-luna-source-tool-v1.js";
import type { PublicAuditLunaConsentUiInspectionResultV1 } from "./public-audit-luna-consent-ui-inspection-v1.js";
import { createPublicAuditLunaInvestigationFlowV1 } from "./public-audit-luna-investigation-flow-v1.js";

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
  coverage: { observedControlIds: [], unobserved: [{ controlId: "DS-HDR-01", stage: "deterministic_checks", causeCode: "not_run" }], essentialObservationStatus: "incomplete" },
});

const recheckRequest = response({ kind: "recheck_control", controlId: "DS-HDR-01", hostname: "example.org", phase: "before_consent" });
const sourceRequest = response({ kind: "retrieve_registered_source", sourceRef: "es-lssi", version: "es-lssi-v1" });
const uiRequest = response({ kind: "inspect_consent_ui" });
const recheckResult: PublicAuditLunaRecheckResultV1 = {
  status: "rechecked", controlId: "DS-HDR-01", hostname: "example.org", phase: "before_consent",
  evidence: { finalScheme: "https", hsts: true }, requestsCount: 1, bytesCount: 128, causeCode: null,
};
const retrievedSource: Extract<PublicAuditLunaSourceToolBrokerResultV1, { status: "source_retrieved" }> = {
  status: "source_retrieved", source: {
    status: "retrieved", sourceRef: "es-lssi", version: "es-lssi-v1", title: "title", issuer: "issuer",
    jurisdiction: "jurisdiction", language: "es", contentType: "text/html", sha256: "a".repeat(64),
    untrustedText: "Private source content",
  },
};
const interpretedUi: PublicAuditLunaConsentUiInspectionResultV1 = {
  status: "interpreted", interpretation: {
    policyVersion: "public-audit-consent-ui-interpretation-v1", bannerPresence: "visible", certainty: "confirmed",
    controls: [],
  },
};

function dependencies(initialResponse = response()) {
  return {
    analyze: vi.fn().mockResolvedValue(initialResponse),
    sourceTool: { execute: vi.fn().mockResolvedValue(retrievedSource) },
    recheckTool: { execute: vi.fn().mockResolvedValue(recheckResult) },
    inspectConsentUi: { execute: vi.fn().mockResolvedValue(interpretedUi) },
  };
}

describe("public audit Luna investigation flow v1", () => {
  it("returns the initial result without dispatch when Luna requests no action", async () => {
    const deps = dependencies();
    const flow = createPublicAuditLunaInvestigationFlowV1(deps);

    await expect(flow.execute(run(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .resolves.toMatchObject({ action: "no_request", initialResponse: response(), finalResponse: null });
    expect(deps.analyze).toHaveBeenCalledOnce();
    expect(deps.sourceTool.execute).not.toHaveBeenCalled();
    expect(deps.recheckTool.execute).not.toHaveBeenCalled();
    expect(deps.inspectConsentUi.execute).not.toHaveBeenCalled();
  });

  it("retrieves only a registered source then performs one terminal reassessment", async () => {
    const final = response({ kind: "inspect_consent_ui" });
    const deps = dependencies(sourceRequest);
    deps.analyze.mockResolvedValueOnce(sourceRequest).mockResolvedValueOnce(final);
    const flow = createPublicAuditLunaInvestigationFlowV1(deps);
    const signal = new AbortController().signal;

    const result = await flow.execute(run(), PUBLIC_AUDIT_SOURCES_V2, signal);

    expect(result).toMatchObject({ action: "source", sourceStatus: "source_retrieved", finalResponse: final });
    expect(JSON.stringify(result)).not.toContain("Private source content");
    expect(deps.sourceTool.execute).toHaveBeenCalledOnce();
    expect(deps.recheckTool.execute).not.toHaveBeenCalled();
    expect(deps.inspectConsentUi.execute).not.toHaveBeenCalled();
    expect(deps.analyze.mock.calls[1]?.[2]).toMatchObject({ signal, retrievedSource: retrievedSource.source });
    expect(deps.analyze).toHaveBeenCalledTimes(2);
  });

  it("rechecks deterministically then performs one terminal reassessment", async () => {
    const final = response();
    const deps = dependencies(recheckRequest);
    deps.analyze.mockResolvedValueOnce(recheckRequest).mockResolvedValueOnce(final);
    const flow = createPublicAuditLunaInvestigationFlowV1(deps);
    const signal = new AbortController().signal;

    await expect(flow.execute(run(), PUBLIC_AUDIT_SOURCES_V2, signal))
      .resolves.toMatchObject({ action: "recheck", recheckResult, finalResponse: final });
    expect(deps.recheckTool.execute).toHaveBeenCalledOnce();
    expect(deps.sourceTool.execute).not.toHaveBeenCalled();
    expect(deps.inspectConsentUi.execute).not.toHaveBeenCalled();
    expect(deps.analyze.mock.calls[1]?.[2]).toMatchObject({ signal, recheck: recheckResult });
    expect(deps.analyze).toHaveBeenCalledTimes(2);
  });

  it("captures and interprets only the initial consent UI without a text followup", async () => {
    const deps = dependencies(uiRequest);
    const flow = createPublicAuditLunaInvestigationFlowV1(deps);

    await expect(flow.execute(run(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .resolves.toMatchObject({ action: "consent_ui", consentUiResult: interpretedUi, finalResponse: null });
    expect(deps.inspectConsentUi.execute).toHaveBeenCalledOnce();
    expect(deps.sourceTool.execute).not.toHaveBeenCalled();
    expect(deps.recheckTool.execute).not.toHaveBeenCalled();
    expect(deps.analyze).toHaveBeenCalledOnce();
  });

  it("does not run a followup after unavailable source or inconclusive recheck", async () => {
    const sourceDeps = dependencies(sourceRequest);
    sourceDeps.sourceTool.execute.mockResolvedValue({ status: "source_unavailable", reason: "http_unavailable" });
    await createPublicAuditLunaInvestigationFlowV1(sourceDeps).execute(run(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal);
    expect(sourceDeps.analyze).toHaveBeenCalledOnce();

    const recheckDeps = dependencies(recheckRequest);
    recheckDeps.recheckTool.execute.mockResolvedValue({ status: "unavailable", controlId: "DS-HDR-01", hostname: "example.org", phase: "before_consent", causeCode: "connection_failed" });
    await createPublicAuditLunaInvestigationFlowV1(recheckDeps).execute(run(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal);
    expect(recheckDeps.analyze).toHaveBeenCalledOnce();
  });

  it("keeps the final response terminal and stops cleanly on cancellation", async () => {
    const final = response({ kind: "recheck_control", controlId: "DS-HDR-01", hostname: "example.org", phase: "before_consent" });
    const deps = dependencies(sourceRequest);
    deps.analyze.mockResolvedValueOnce(sourceRequest).mockResolvedValueOnce(final);
    const result = await createPublicAuditLunaInvestigationFlowV1(deps).execute(run(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal);
    expect(result).toMatchObject({ finalResponse: final, toolRequestPending: true });
    expect(deps.analyze).toHaveBeenCalledTimes(2);
    expect(deps.sourceTool.execute).toHaveBeenCalledOnce();

    const cancelled = new AbortController();
    cancelled.abort();
    await expect(createPublicAuditLunaInvestigationFlowV1(dependencies())
      .execute(run(), PUBLIC_AUDIT_SOURCES_V2, cancelled.signal)).rejects.toThrow("cancelled");
  });
});
