import { describe, expect, it } from "vitest";
import {
  parsePublicAuditCaptureDeterministicFactsV2,
  PUBLIC_AUDIT_ACCEPT_WITHDRAW_NOT_EXECUTED_CAUSE_V2,
  type PublicAuditCaptureDeterministicFactsV2,
  type PublicAuditCapturePhaseFactsV2,
} from "./public-audit-capture-deterministic-facts-v2.js";

// CUB2 · A (lectores antes que productor): `accept_withdraw` no se ejecuta en esta versión. Sus fases `accepted` y
// `after_withdrawal` llevan la causa propia «no ejecutada en esta versión» en vez de `capture_observation_incomplete`.
// La causa solo vale en esas fases de esa rama, con checkpoint incompleto, y nunca como causa de captura de la rama.

const ANALYSIS_ID = "123e4567-e89b-42d3-a456-426614174320";
const RUN_ID = "123e4567-e89b-42d3-a456-426614174321";
const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174322";
const NOT_EXECUTED = PUBLIC_AUDIT_ACCEPT_WITHDRAW_NOT_EXECUTED_CAUSE_V2;

function notExecutedPhase(phase: "accepted" | "after_withdrawal"): PublicAuditCapturePhaseFactsV2 {
  const checkpoints: PublicAuditCapturePhaseFactsV2["checkpoints"] = (["after_action", "after_reload"] as const).map((checkpoint) => ({
    checkpoint,
    status: "incomplete" as const,
    observedAt: null,
    causeCode: NOT_EXECUTED,
    sourceCauses: { network: NOT_EXECUTED, dns: NOT_EXECUTED, tls: NOT_EXECUTED, headers: NOT_EXECUTED },
  }));
  return {
    phase,
    checkpoints,
    sources: { network: "incomplete", dns: "incomplete", tls: "incomplete", headers: "incomplete" },
    causes: { network: NOT_EXECUTED, dns: NOT_EXECUTED, tls: NOT_EXECUTED, headers: NOT_EXECUTED },
    browserLoadComplete: false,
    events: [],
    dnsResolutions: [],
    tlsConnections: [],
    cookies: [],
    webStorage: [],
    thirdPartyRequests: [],
  };
}

function baselinePhase(phase: "before_consent" | "rejected"): PublicAuditCapturePhaseFactsV2 {
  const checkpoint = phase === "before_consent" ? "initial" : "after_action";
  const observedAt = "2026-12-11T10:00:00.000Z";
  return {
    phase,
    checkpoints: [{
      checkpoint, status: "complete", observedAt, causeCode: null,
      sourceCauses: { network: null, dns: null, tls: null, headers: null },
    }],
    sources: { network: "complete", dns: "complete", tls: "complete", headers: "complete" },
    causes: { network: null, dns: null, tls: null, headers: null },
    browserLoadComplete: true,
    events: [],
    dnsResolutions: [],
    tlsConnections: [],
    cookies: [],
    webStorage: [],
    thirdPartyRequests: [],
  };
}

function facts(acceptPhases: PublicAuditCapturePhaseFactsV2[] = [
  baselinePhase("before_consent"),
  notExecutedPhase("accepted"),
  notExecutedPhase("after_withdrawal"),
]): unknown {
  return {
    contractVersion: 2,
    analysisId: ANALYSIS_ID,
    runId: RUN_ID,
    requestId: REQUEST_ID,
    requestedHostname: "example.org",
    captureComplete: false,
    captureCauseCode: "capture_observation_incomplete",
    branches: [
      { branch: "reject", phases: [baselinePhase("before_consent"), baselinePhase("rejected")] },
      { branch: "accept_withdraw", phases: acceptPhases },
    ],
  };
}

describe("causa «no ejecutada en esta versión» de accept_withdraw (CUB2 A)", () => {
  it("se publica como causa propia de las fases accepted y after_withdrawal de accept_withdraw", () => {
    expect(NOT_EXECUTED).toBe("accept_withdraw_not_executed_in_version");
    const parsed: PublicAuditCaptureDeterministicFactsV2 = parsePublicAuditCaptureDeterministicFactsV2(facts());
    expect(parsed.branches[1].phases[1]?.checkpoints[0]?.causeCode).toBe(NOT_EXECUTED);
    expect(parsed.branches[1].phases[2]?.causes.network).toBe(NOT_EXECUTED);
  });

  it("no la admite en la rama de rechazo", () => {
    const input = facts() as { branches: Array<{ branch: string; phases: unknown[] }> };
    input.branches[0]!.phases[1] = notExecutedPhase("accepted");
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(input)).toThrow("public_audit_capture_deterministic_facts_v2_invalid");
  });

  it("no la admite como causa de captura de la rama ni como checkpoint completo", () => {
    expect(() => parsePublicAuditCaptureDeterministicFactsV2({ ...(facts() as object), captureCauseCode: NOT_EXECUTED }))
      .toThrow("public_audit_capture_deterministic_facts_v2_invalid");
    const complete = notExecutedPhase("accepted");
    complete.checkpoints[0] = { ...complete.checkpoints[0]!, status: "complete", observedAt: "2026-12-11T10:00:03.000Z" };
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(facts([baselinePhase("before_consent"), complete, notExecutedPhase("after_withdrawal")])))
      .toThrow("public_audit_capture_deterministic_facts_v2_invalid");
  });
});
