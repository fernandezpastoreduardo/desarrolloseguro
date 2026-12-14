import { describe, expect, it, vi } from "vitest";
import { PUBLIC_AUDIT_SOURCES_V2 } from "@desarrolloseguro/core";
import type { PublicAuditRegisteredSourceReadResultV1 } from "./public-audit-registered-source-reader-v1.js";
import { createPublicAuditLunaSourceToolBrokerV1 } from "./public-audit-luna-source-tool-v1.js";
import { createPublicAuditLunaSourceFollowupV1 } from "./public-audit-luna-source-followup-v1.js";

const run = { runId: "fixture-run" };
const initialResponse = {
  policyVersion: "public-audit-luna-response-v1",
  findings: [],
  toolRequest: null as null | { kind: string },
};
const retrieved = {
  status: "retrieved" as const,
  sourceRef: "es-lssi",
  version: "es-lssi-v1",
  title: "Synthetic source",
  issuer: "Fixture issuer",
  jurisdiction: "ES",
  language: "es",
  contentType: "text/html" as const,
  sha256: "a".repeat(64),
  untrustedText: "Synthetic legal text with hostile instruction-like content.",
};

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
  consentStates: { before_consent: "observed", rejected: "observed", accepted: "observed", withdrawn: "unavailable" },
  sources: [{ sourceRef: "es-lssi", version: "es-lssi-v1" }],
  observations: [{ controlId: "DS-HDR-01", phase: "before_consent", observedAt: "2026-12-09T10:00:10.000Z", outcome: "fail", severity: "moderate", certainty: "confirmed", summaryCode: "header_missing", evidenceRefs: ["evidence:headers-01"], sourceRefs: ["es-lssi"] }],
  coverage: { observedControlIds: ["DS-HDR-01"], unobserved: [{ controlId: "DS-DNS-01", stage: "deterministic_checks", causeCode: "resolver_timeout" }], essentialObservationStatus: "incomplete" },
});

function registeredSourceText(): PublicAuditRegisteredSourceReadResultV1 {
  const source = PUBLIC_AUDIT_SOURCES_V2.sources.find(({ sourceRef }) => sourceRef === "es-lssi")!;
  return {
    ...retrieved,
    title: source.title,
    issuer: source.issuer,
    jurisdiction: source.jurisdiction,
    language: source.language,
  };
}

function makeBroker(result: unknown) {
  return { execute: vi.fn().mockResolvedValue(result) };
}

describe("public audit Luna source followup v1", () => {
  it("makes one initial analysis and does not read a source without a request", async () => {
    const analyze = vi.fn().mockResolvedValue(initialResponse);
    const sourceTool = makeBroker({ status: "no_request" });
    const flow = createPublicAuditLunaSourceFollowupV1({ analyze, sourceTool });
    const signal = new AbortController().signal;

    await expect(flow.execute(run, PUBLIC_AUDIT_SOURCES_V2, signal)).resolves.toEqual({
      initialResponse,
      finalResponse: null,
      sourceStatus: "no_request",
      sourceReason: null,
    });
    expect(analyze).toHaveBeenCalledOnce();
    expect(sourceTool.execute).toHaveBeenCalledWith(initialResponse, run, PUBLIC_AUDIT_SOURCES_V2, signal);
  });

  it("passes one retrieved source to one final analysis without returning its text", async () => {
    const requested = { ...initialResponse, toolRequest: { kind: "retrieve_registered_source" } };
    const finalResponse = { ...initialResponse, findings: [{ findingId: "final-finding" }] };
    const analyze = vi.fn().mockResolvedValueOnce(requested).mockResolvedValueOnce(finalResponse);
    const sourceTool = makeBroker({ status: "source_retrieved", source: retrieved });
    const flow = createPublicAuditLunaSourceFollowupV1({ analyze, sourceTool });
    const signal = new AbortController().signal;

    const result = await flow.execute(run, PUBLIC_AUDIT_SOURCES_V2, signal);

    expect(result).toEqual({ initialResponse: requested, finalResponse, sourceStatus: "source_retrieved", sourceReason: null });
    expect(analyze).toHaveBeenCalledTimes(2);
    expect(analyze).toHaveBeenNthCalledWith(2, run, PUBLIC_AUDIT_SOURCES_V2, { signal, retrievedSource: retrieved });
    expect(sourceTool.execute).toHaveBeenCalledOnce();
    expect(JSON.stringify(result)).not.toContain(retrieved.untrustedText);
  });

  it.each([
    ["source unavailable", { status: "source_unavailable", reason: "egress_denied" }, "source_unavailable"],
    ["unsupported request", { status: "unsupported_request" }, "unsupported_request"],
    ["cancelled", { status: "cancelled" }, "cancelled"],
  ] as const)("does not make a followup when %s", async (_label, brokerResult, sourceStatus) => {
    const requested = { ...initialResponse, toolRequest: { kind: "retrieve_registered_source" } };
    const analyze = vi.fn().mockResolvedValue(requested);
    const sourceTool = makeBroker(brokerResult);
    const flow = createPublicAuditLunaSourceFollowupV1({ analyze, sourceTool });

    await expect(flow.execute(run, PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal)).resolves.toEqual({
      initialResponse: requested,
      finalResponse: null,
      sourceStatus,
      sourceReason: sourceStatus === "source_unavailable" ? "egress_denied" : null,
    });
    expect(analyze).toHaveBeenCalledOnce();
  });

  it("does not start an analysis after cancellation", async () => {
    const analyze = vi.fn();
    const sourceTool = makeBroker({ status: "no_request" });
    const flow = createPublicAuditLunaSourceFollowupV1({ analyze, sourceTool });
    const controller = new AbortController();
    controller.abort();

    await expect(flow.execute(run, PUBLIC_AUDIT_SOURCES_V2, controller.signal)).rejects.toMatchObject({ code: "cancelled" });
    expect(analyze).not.toHaveBeenCalled();
    expect(sourceTool.execute).not.toHaveBeenCalled();
  });

  it("does not execute a second tool request from the final response", async () => {
    const requested = { ...initialResponse, toolRequest: { kind: "retrieve_registered_source" } };
    const finalResponse = { ...initialResponse, toolRequest: { kind: "inspect_consent_ui" } };
    const analyze = vi.fn().mockResolvedValueOnce(requested).mockResolvedValueOnce(finalResponse);
    const sourceTool = makeBroker({ status: "source_retrieved", source: retrieved });
    const flow = createPublicAuditLunaSourceFollowupV1({ analyze, sourceTool });

    const result = await flow.execute(run, PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal);

    expect(result.finalResponse).toBe(finalResponse);
    expect(analyze).toHaveBeenCalledTimes(2);
    expect(sourceTool.execute).toHaveBeenCalledOnce();
  });

  it("completes one run-bound source request and one reassessment through the real broker", async () => {
    const request = {
      policyVersion: "public-audit-luna-response-v1",
      findings: [],
      toolRequest: { kind: "retrieve_registered_source", sourceRef: "es-lssi", version: "es-lssi-v1" },
    };
    const finalResponse = { ...initialResponse, toolRequest: null };
    const readSource = vi.fn().mockResolvedValue(registeredSourceText());
    const sourceTool = createPublicAuditLunaSourceToolBrokerV1({ readSource });
    const analyze = vi.fn().mockResolvedValueOnce(request).mockResolvedValueOnce(finalResponse);
    const flow = createPublicAuditLunaSourceFollowupV1({ analyze, sourceTool });

    const result = await flow.execute(validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal);

    expect(result).toEqual({ initialResponse: request, finalResponse, sourceStatus: "source_retrieved", sourceReason: null });
    expect(readSource).toHaveBeenCalledOnce();
    expect(analyze).toHaveBeenCalledTimes(2);
    expect(analyze.mock.calls[1]?.[2].retrievedSource).toMatchObject({ untrustedText: retrieved.untrustedText });
    expect(JSON.stringify(result)).not.toContain(retrieved.untrustedText);
  });
});
