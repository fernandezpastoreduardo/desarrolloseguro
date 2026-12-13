import { describe, expect, it, vi } from "vitest";
import type { PublicAuditLunaAdvisoryV2, PublicAuditLunaInputV2 } from "@desarrolloseguro/core";
import { projectPublicAuditLunaModelAdvisoriesV2 } from "./public-audit-luna-model-advisories-projector-v2.js";

const evidenceRef = "123e4567-e89b-42d3-a456-426614174222";
const candidate: PublicAuditLunaAdvisoryV2 = { policyVersion: "public-audit-luna-advisory-v2", terminal: {
  kind: "candidate_report", state: "complete", reasonCode: "analysis_complete", candidates: [{
    category: "tracking_after_rejection", summaryCode: "external_request_after_rejection",
    evidenceRefs: [evidenceRef], sourceRefs: ["es-lssi"],
  }],
} };
const request: PublicAuditLunaAdvisoryV2 = { policyVersion: "public-audit-luna-advisory-v2", terminal: {
  kind: "request_registered_source", sourceRef: "es-lssi", version: "es-lssi-v1", evidenceRefs: [evidenceRef],
} };

const manifest = { policyVersion: "public-audit-luna-input-v2", capabilities: { mode: "text_only", vision: "disabled" },
  run: { runId: "123e4567-e89b-42d3-a456-426614174220", hostname: "example.org", finalHostname: "example.org",
    profileVersion: "public-audit-v1", deterministicRulesVersion: "public-deterministic-rules-v1", status: "complete",
    consentStates: { before_consent: "observed", rejected: "observed", accepted: "observed", withdrawn: "observed" },
    observations: [], coverage: { essentialObservationStatus: "complete", unobservedCount: 0,
      disabledTools: ["inspect_consent_ui"] } },
  evidence: [{ evidenceRef, kind: "http", phase: "rejected", observedAt: "2026-12-11T10:00:00.000Z",
    branch: "reject", checkpoint: "after_action", hostname: "example.org", scheme: "https",
    resourceType: "document", responseOutcome: "completed", statusCode: 200, transition: "initial",
    toHostname: null, toScheme: null, initiator: null }],
  sources: [{ sourceRef: "es-lssi", version: "es-lssi-v1", kind: "legal_primary", jurisdiction: "ES" }],
} as unknown as PublicAuditLunaInputV2;

describe("Luna model advisories projector V2", () => {
  it("publishes candidates from the terminal report advisory without scoring fields", () => {
    const createId = vi.fn().mockReturnValue("123e4567-e89b-42d3-a456-426614174224");
    const projected = projectPublicAuditLunaModelAdvisoriesV2({
      action: "registered_source", initialAdvisory: request, finalAdvisory: candidate,
      followupStatus: "available", requestPending: false,
    }, manifest, createId);

    expect(projected).toEqual([{
      advisoryRef: "123e4567-e89b-42d3-a456-426614174224",
      category: "tracking_after_rejection",
      summaryCode: "external_request_after_rejection",
      evidenceRefs: [evidenceRef],
      sourceRefs: ["es-lssi"],
    }]);
    expect(JSON.stringify(projected)).not.toMatch(/severity|certainty|status|score/u);
    expect(createId).toHaveBeenCalledOnce();
  });

  it("uses the initial candidate only when no follow-up was requested", () => {
    expect(projectPublicAuditLunaModelAdvisoriesV2({
      action: "no_request", initialAdvisory: candidate, finalAdvisory: null,
      followupStatus: "not_requested", requestPending: false,
    }, manifest, () => "123e4567-e89b-42d3-a456-426614174224")).toHaveLength(1);
  });

  it.each(["unavailable", "cancelled"] as const)("does not reuse an initial tool request after %s follow-up", (status) => {
    expect(projectPublicAuditLunaModelAdvisoriesV2({
      action: status === "cancelled" ? "cancelled" : "registered_source",
      initialAdvisory: request, finalAdvisory: null,
      followupStatus: status, requestPending: status === "unavailable",
    }, manifest, () => "123e4567-e89b-42d3-a456-426614174224")).toEqual([]);
  });

  it("rejects malformed or duplicate generated advisory identities", () => {
    const duplicate = vi.fn().mockReturnValue("123e4567-e89b-42d3-a456-426614174224");
    if (candidate.terminal.kind !== "candidate_report") throw new Error("fixture_invalid");
    const twoCandidates = { ...candidate, terminal: { ...candidate.terminal,
      candidates: [...candidate.terminal.candidates, ...candidate.terminal.candidates] } };
    expect(() => projectPublicAuditLunaModelAdvisoriesV2({
      action: "no_request", initialAdvisory: twoCandidates, finalAdvisory: null,
      followupStatus: "not_requested", requestPending: false,
    }, manifest, duplicate)).toThrow("public_audit_luna_model_advisories_projector_v2_invalid");
    expect(() => projectPublicAuditLunaModelAdvisoriesV2({
      action: "no_request", initialAdvisory: candidate, finalAdvisory: null,
      followupStatus: "not_requested", requestPending: false,
    }, manifest, () => "bad-id")).toThrow("public_audit_luna_model_advisories_projector_v2_invalid");
    expect(() => projectPublicAuditLunaModelAdvisoriesV2({
      action: "no_request", initialAdvisory: request, finalAdvisory: null,
      followupStatus: "not_requested", requestPending: false,
    }, manifest, () => "123e4567-e89b-42d3-a456-426614174224"))
      .toThrow("public_audit_luna_model_advisories_projector_v2_invalid");
  });
});
