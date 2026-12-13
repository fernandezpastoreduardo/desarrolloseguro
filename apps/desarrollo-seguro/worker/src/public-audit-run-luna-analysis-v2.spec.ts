import { describe, expect, it, vi } from "vitest";
import type { PublicAuditLunaAdvisoryV2, PublicAuditLunaInputV2 } from "@desarrolloseguro/core";
import type { PublicAuditLunaInvestigationFlowResultV2 } from "./public-audit-luna-investigation-flow-v2.js";
import { createPublicAuditRunLunaAnalysisV2 } from "./public-audit-run-luna-analysis-v2.js";

const evidenceRef = "123e4567-e89b-42d3-a456-426614174222";
const manifest = {
  policyVersion: "public-audit-luna-input-v2",
  capabilities: { mode: "text_only", vision: "disabled" },
  run: {
    runId: "123e4567-e89b-42d3-a456-426614174220",
    hostname: "example.org",
    finalHostname: "example.org",
    profileVersion: "public-audit-v1",
    deterministicRulesVersion: "public-deterministic-rules-v1",
    status: "complete",
    consentStates: { before_consent: "observed", rejected: "observed", accepted: "observed", withdrawn: "observed" },
    observations: [],
    coverage: { essentialObservationStatus: "complete", unobservedCount: 0, disabledTools: ["inspect_consent_ui"] },
  },
  evidence: [{
    evidenceRef, kind: "http", phase: "rejected", observedAt: "2026-12-11T10:00:00.000Z",
    branch: "reject", checkpoint: "after_action", hostname: "example.org", scheme: "https",
    resourceType: "document", responseOutcome: "completed", statusCode: 200, transition: "initial",
    toHostname: null, toScheme: null, initiator: null,
  }],
  sources: [],
} as unknown as PublicAuditLunaInputV2;

const candidate: PublicAuditLunaAdvisoryV2 = {
  policyVersion: "public-audit-luna-advisory-v2",
  terminal: {
    kind: "candidate_report",
    state: "complete",
    reasonCode: "analysis_complete",
    candidates: [{
      category: "technical_behavior",
      summaryCode: "technical_result_requires_review",
      evidenceRefs: [evidenceRef],
      sourceRefs: [],
    }],
  },
};

const completedInvestigation: PublicAuditLunaInvestigationFlowResultV2 = {
  action: "no_request",
  initialAdvisory: candidate,
  finalAdvisory: null,
  followupStatus: "not_requested",
  requestPending: false,
};

describe("public audit Luna analysis runner V2", () => {
  it("maps a flow failure to one stable error without leaking details or retrying", async () => {
    const flow = vi.fn(async () => {
      throw new Error("private https://example.org/path?token=secret sk-proj-secret");
    });
    const runner = createPublicAuditRunLunaAnalysisV2({ flow: { execute: flow }, createId: vi.fn() });

    await expectStableError(
      runner.execute(manifest, new AbortController().signal),
      "public_audit_run_luna_analysis_v2_investigation_failed",
    );
    expect(flow).toHaveBeenCalledTimes(1);
  });

  it("maps an invalid projected advisory ID to one stable error without retrying", async () => {
    const flow = vi.fn(async () => completedInvestigation);
    const createId = vi.fn(() => "invalid-id");
    const runner = createPublicAuditRunLunaAnalysisV2({ flow: { execute: flow }, createId });

    await expectStableError(
      runner.execute(manifest, new AbortController().signal),
      "public_audit_run_luna_analysis_v2_advisory_projection_failed",
    );
    expect(flow).toHaveBeenCalledTimes(1);
    expect(createId).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid dependencies before invoking the flow", () => {
    const flow = vi.fn(async () => completedInvestigation);
    expect(() => createPublicAuditRunLunaAnalysisV2({
      flow: { execute: flow, unexpected: true } as never,
      createId: vi.fn(),
    })).toThrow("public_audit_run_luna_analysis_v2_dependencies_invalid");
    expect(flow).not.toHaveBeenCalled();
  });

  it("rejects an invalid signal before invoking the flow", async () => {
    const flow = vi.fn(async () => completedInvestigation);
    const runner = createPublicAuditRunLunaAnalysisV2({ flow: { execute: flow }, createId: vi.fn() });

    await expect(runner.execute(manifest, {} as AbortSignal))
      .rejects.toThrow("public_audit_run_luna_analysis_v2_signal_invalid");
    expect(flow).not.toHaveBeenCalled();
  });
});

async function expectStableError(promise: Promise<unknown>, code: string): Promise<void> {
  try {
    await promise;
    throw new Error("expected_failure_not_observed");
  } catch (error) {
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe(code);
    expect((error as Error).cause).toBeUndefined();
    expect(String(error)).not.toMatch(/private|secret|example\.org|sk-proj/iu);
  }
}
