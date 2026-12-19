import { describe, expect, it } from "vitest";
import { parsePublicAuditCaptureDeterministicFactsV2 } from "./public-audit-capture-deterministic-facts-v2.js";

const BASE_TIME = "2026-12-11T10:00:00.000Z";
const LATER = "2026-12-11T10:00:01.000Z";

function phase(name: "before_consent" | "rejected" | "accepted" | "after_withdrawal", ...times: string[]) {
  const checkpoints = name === "before_consent" ? ["initial"] : name === "rejected" ? ["after_action"] : ["after_action", "after_reload"];
  return {
    phase: name,
    checkpoints: checkpoints.map((checkpoint, index) => ({
      checkpoint, status: "complete", observedAt: times[index]!, causeCode: null,
      sourceCauses: { network: null, dns: null, tls: null, headers: null },
    })),
    sources: { network: "complete", dns: "complete", tls: "complete", headers: "complete" },
    causes: { network: null, dns: null, tls: null, headers: null },
    browserLoadComplete: true,
    events: [], dnsResolutions: [], tlsConnections: [], cookies: [], webStorage: [], thirdPartyRequests: [],
  };
}

/** Raw envelope (unknown) so each test can add or break the optional `identifierTransmission` key. */
function envelope(beforeConsent: Record<string, unknown>): unknown {
  return {
    contractVersion: 2,
    analysisId: "123e4567-e89b-42d3-a456-426614174220",
    runId: "123e4567-e89b-42d3-a456-426614174221",
    requestId: "123e4567-e89b-42d3-a456-426614174222",
    requestedHostname: "example.org",
    captureComplete: true,
    captureCauseCode: null,
    branches: [
      { branch: "reject", phases: [{ ...phase("before_consent", BASE_TIME), ...beforeConsent }, phase("rejected", LATER)] },
      { branch: "accept_withdraw", phases: [phase("before_consent", BASE_TIME), phase("accepted", LATER, LATER), phase("after_withdrawal", LATER, LATER)] },
    ],
  };
}

const MEASURED = { status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "alpha-ads", proof: "stored" }] };

describe("public audit capture deterministic facts v2: identifierTransmission (C3b-1)", () => {
  it("keeps the measurement dated at the initial checkpoint of before_consent", () => {
    const parsed = parsePublicAuditCaptureDeterministicFactsV2(envelope({
      identifierTransmission: { observedAt: BASE_TIME, ...MEASURED },
    }));
    expect(parsed.branches[0].phases[0]!.identifierTransmission).toEqual({ observedAt: BASE_TIME, ...MEASURED });
  });

  it("is absent from the output when the facts carry no measurement", () => {
    const parsed = parsePublicAuditCaptureDeterministicFactsV2(envelope({}));
    expect(Object.hasOwn(parsed.branches[0].phases[0]!, "identifierTransmission")).toBe(false);
    expect(Object.hasOwn(parsed.branches[1].phases[0]!, "identifierTransmission")).toBe(false);
  });

  it("rejects a measurement whose observedAt is not the initial checkpoint", () => {
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(envelope({
      identifierTransmission: { observedAt: LATER, ...MEASURED },
    }))).toThrow();
  });

  it("rejects a measurement with extra fields or an invalid state table entry", () => {
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(envelope({
      identifierTransmission: { observedAt: BASE_TIME, ...MEASURED, value: "abc12345" },
    }))).toThrow();
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(envelope({
      identifierTransmission: { observedAt: BASE_TIME, status: "not_measured_budget", providers: [{ providerId: "alpha-ads", proof: "both" }] },
    }))).toThrow();
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(envelope({
      identifierTransmission: { observedAt: BASE_TIME, status: "not_measured_budget", completedProofs: ["stored", "repeated"], providers: [] },
    }))).toThrow();
  });

  it("accepts the measurement in rejected, dated at after_action, and keeps it in the parsed phase", () => {
    const withRejected = envelope({});
    (withRejected as { branches: Array<{ phases: Array<Record<string, unknown>> }> }).branches[0]!.phases[1] = {
      ...phase("rejected", LATER), identifierTransmission: { observedAt: LATER, ...MEASURED },
    };
    const parsed = parsePublicAuditCaptureDeterministicFactsV2(withRejected);
    expect(parsed.branches[0]!.phases[1]!.identifierTransmission).toEqual({ observedAt: LATER, ...MEASURED });
  });

  it("rejects the rejected-phase measurement dated at another instant than its after_action checkpoint", () => {
    const withRejected = envelope({});
    (withRejected as { branches: Array<{ phases: Array<Record<string, unknown>> }> }).branches[0]!.phases[1] = {
      ...phase("rejected", LATER), identifierTransmission: { observedAt: BASE_TIME, ...MEASURED },
    };
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(withRejected)).toThrow();
  });

  it("rejects the measurement in phases other than before_consent and rejected", () => {
    const withAccepted = envelope({});
    (withAccepted as { branches: Array<{ phases: Array<Record<string, unknown>> }> }).branches[0]!.phases[1] = {
      ...phase("accepted", LATER, LATER), identifierTransmission: { observedAt: LATER, ...MEASURED },
    };
    expect(() => parsePublicAuditCaptureDeterministicFactsV2(withAccepted)).toThrow();
  });
});
