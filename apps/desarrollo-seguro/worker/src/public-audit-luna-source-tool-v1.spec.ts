import { describe, expect, it, vi } from "vitest";
import { PUBLIC_AUDIT_SOURCES_V2 } from "@desarrolloseguro/core";
import type { PublicAuditRegisteredSourceReadResultV1 } from "./public-audit-registered-source-reader-v1.js";
import { createPublicAuditLunaSourceToolBrokerV1 } from "./public-audit-luna-source-tool-v1.js";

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

const noToolRequest = {
  policyVersion: "public-audit-luna-response-v1",
  findings: [],
  toolRequest: null,
};

const sourceRequest = {
  policyVersion: "public-audit-luna-response-v1",
  findings: [],
  toolRequest: { kind: "retrieve_registered_source", sourceRef: "es-lssi", version: "es-lssi-v1" },
};

function retrievedResult(): PublicAuditRegisteredSourceReadResultV1 {
  const source = PUBLIC_AUDIT_SOURCES_V2.sources.find(({ sourceRef }) => sourceRef === "es-lssi")!;
  return {
    status: "retrieved",
    sourceRef: source.sourceRef,
    version: source.version,
    title: source.title,
    issuer: source.issuer,
    jurisdiction: source.jurisdiction,
    language: source.language,
    contentType: "text/html",
    sha256: "b".repeat(64),
    untrustedText: "Registered official source text",
  };
}

describe("public audit Luna source tool broker v1", () => {
  it("returns no request without calling the source reader", async () => {
    const readSource = vi.fn().mockResolvedValue(retrievedResult());
    const broker = createPublicAuditLunaSourceToolBrokerV1({ readSource });

    await expect(broker.execute(noToolRequest, validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .resolves.toEqual({ status: "no_request" });
    expect(readSource).not.toHaveBeenCalled();
  });

  it("reads only the requested catalogued ref and returns its ephemeral result", async () => {
    const readSource = vi.fn().mockResolvedValue(retrievedResult());
    const broker = createPublicAuditLunaSourceToolBrokerV1({ readSource });
    const controller = new AbortController();

    const result = await broker.execute(sourceRequest, validRun(), PUBLIC_AUDIT_SOURCES_V2, controller.signal);

    expect(readSource).toHaveBeenCalledTimes(1);
    expect(readSource).toHaveBeenCalledWith({
      sourceRef: "es-lssi",
      version: "es-lssi-v1",
      runSources: [{ sourceRef: "es-lssi", version: "es-lssi-v1" }],
      signal: controller.signal,
    });
    expect(result).toEqual({ status: "source_retrieved", source: retrievedResult() });
  });

  it("does not execute deterministic rechecks in this source-only broker", async () => {
    const readSource = vi.fn().mockResolvedValue(retrievedResult());
    const broker = createPublicAuditLunaSourceToolBrokerV1({ readSource });
    const recheckRequest = {
      policyVersion: "public-audit-luna-response-v1",
      findings: [],
      toolRequest: { kind: "recheck_control", controlId: "DS-HDR-01", hostname: "example.org", phase: "before_consent" },
    };

    await expect(broker.execute(recheckRequest, validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .resolves.toEqual({ status: "unsupported_request" });
    expect(readSource).not.toHaveBeenCalled();
  });

  it("does not execute a consent UI proposal in the source-only broker", async () => {
    const readSource = vi.fn().mockResolvedValue(retrievedResult());
    const broker = createPublicAuditLunaSourceToolBrokerV1({ readSource });
    const inspectRequest = {
      policyVersion: "public-audit-luna-response-v1",
      findings: [],
      toolRequest: { kind: "inspect_consent_ui" },
    };

    await expect(broker.execute(inspectRequest, validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .resolves.toEqual({ status: "unsupported_request" });
    expect(readSource).not.toHaveBeenCalled();
  });

  it.each([
    ["foreign source", { toolRequest: { kind: "retrieve_registered_source", sourceRef: "eu-gdpr", version: "eu-gdpr-v1" } }],
    ["extra fields", { toolRequest: { kind: "retrieve_registered_source", sourceRef: "es-lssi", version: "es-lssi-v1", url: "https://attacker.example/" } }],
  ])("rejects %s before invoking the reader", async (_label, override) => {
    const readSource = vi.fn().mockResolvedValue(retrievedResult());
    const broker = createPublicAuditLunaSourceToolBrokerV1({ readSource });

    await expect(broker.execute({ ...sourceRequest, ...override }, validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .rejects.toThrow("public_audit_luna_source_tool_input_invalid");
    expect(readSource).not.toHaveBeenCalled();
  });

  it("honors cancellation before reading and preserves cancellation from the reader", async () => {
    const readSource = vi.fn().mockResolvedValue({ status: "unavailable", reason: "request_cancelled" });
    const broker = createPublicAuditLunaSourceToolBrokerV1({ readSource });
    const cancelled = new AbortController();
    cancelled.abort();

    await expect(broker.execute(sourceRequest, validRun(), PUBLIC_AUDIT_SOURCES_V2, cancelled.signal))
      .resolves.toEqual({ status: "cancelled" });
    expect(readSource).not.toHaveBeenCalled();

    await expect(broker.execute(sourceRequest, validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .resolves.toEqual({ status: "cancelled" });
    expect(readSource).toHaveBeenCalledTimes(1);
  });

  it("maps reader failures without exposing thrown details", async () => {
    const readSource = vi.fn().mockRejectedValue(new Error("https://secret.example/private-path"));
    const broker = createPublicAuditLunaSourceToolBrokerV1({ readSource });

    const result = await broker.execute(sourceRequest, validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal);

    expect(result).toEqual({ status: "source_unavailable", reason: "auditor_error" });
    expect(JSON.stringify(result)).not.toContain("secret.example");
  });
});
