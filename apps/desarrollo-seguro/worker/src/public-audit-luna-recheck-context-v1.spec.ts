import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_SOURCES_V2 } from "@desarrolloseguro/core";
import { buildPublicAuditLunaRecheckContextV1 } from "./public-audit-luna-recheck-context-v1.js";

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
    observedControlIds: [],
    unobserved: [{ controlId: "DS-HDR-01", stage: "deterministic_checks", causeCode: "not_run" }],
    essentialObservationStatus: "incomplete",
  },
});

const result = {
  status: "rechecked", controlId: "DS-HDR-01", hostname: "example.org", phase: "before_consent",
  evidence: { finalScheme: "https", hsts: true, nosniff: false }, requestsCount: 1, bytesCount: 128, causeCode: null,
};

describe("public audit Luna recheck context v1", () => {
  it("keeps no recheck out of the original source context", () => {
    expect(() => buildPublicAuditLunaRecheckContextV1(run(), PUBLIC_AUDIT_SOURCES_V2, { status: "no_request" }))
      .not.toThrow();
  });

  it("projects a validated recheck separately from the original observations", () => {
    const context = buildPublicAuditLunaRecheckContextV1(run(), PUBLIC_AUDIT_SOURCES_V2, result);

    expect(context).toMatchObject({
      recheck: { policyVersion: "public-audit-luna-recheck-context-v1", result },
      input: { run: { observations: [] } },
    });
  });

  it.each([
    { ...result, hostname: "attacker.example" },
    { ...result, evidence: { rawHeader: "Set-Cookie: session=secret" } },
    { ...result, bytesCount: 16 * 1024 * 1024 + 1 },
    { ...result, requestsCount: 401 },
    { ...result, phase: "payment" },
    { ...result, extra: "prompt injection" },
    { status: "unavailable", reason: "raw response body" },
  ])("rejects unsafe or unbound recheck output: %o", (unsafe) => {
    expect(() => buildPublicAuditLunaRecheckContextV1(run(), PUBLIC_AUDIT_SOURCES_V2, unsafe))
      .toThrow("public_audit_luna_recheck_context_invalid");
  });
});
