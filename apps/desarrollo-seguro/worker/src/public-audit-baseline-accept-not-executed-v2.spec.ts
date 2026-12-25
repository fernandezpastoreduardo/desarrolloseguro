import { describe, expect, it } from "vitest";
import { createPublicAuditBaselineCaptureBundleV2, type PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";

// CUB2 · A2: en el bundle línea base, `accept_withdraw` no se ejecuta en esta versión. Sus fases accepted y
// after_withdrawal (y su cobertura de navegación) llevan la causa propia, no `capture_observation_incomplete`.
// La rama de rechazo no cambia y la causa de captura de la rama sigue siendo la de siempre.

const IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174060",
  runId: "123e4567-e89b-42d3-a456-426614174061",
  requestId: "123e4567-e89b-42d3-a456-426614174062",
};
const SITE = "example.org";
const NOT_EXECUTED = "accept_withdraw_not_executed_in_version";

function capture(): PublicAuditBaselineCaptureInputV2 {
  return {
    ...IDS, requestedHostname: SITE, observedAt: "2026-12-16T10:00:02.000Z",
    dns: { state: "observed", evidence: { aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public" } },
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
    http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
    browser: { browserLoadComplete: true, cookies: [], webStorage: [], thirdPartyRequests: [] },
  };
}

describe("createPublicAuditBaselineCaptureBundleV2: accept_withdraw no ejecutada (CUB2 A2)", () => {
  it("las fases accepted y after_withdrawal llevan la causa propia en checkpoints, fuentes y resumen", () => {
    const bundle = createPublicAuditBaselineCaptureBundleV2(capture());
    const accept = bundle.deterministicFacts.branches[1].phases;

    for (const phase of accept.slice(1)) {
      expect(phase.checkpoints.every((row) => row.causeCode === NOT_EXECUTED && row.status === "incomplete")).toBe(true);
      expect(Object.values(phase.causes).every((cause) => cause === NOT_EXECUTED)).toBe(true);
      expect(Object.values(phase.sources).every((source) => source === "incomplete")).toBe(true);
    }
  });

  it("la cobertura de navegación de esas fases usa la causa propia y la de la fase rechazada no cambia", () => {
    const { coverage } = createPublicAuditBaselineCaptureBundleV2(capture()).navigationFacts;
    const notExecuted = coverage.filter((row) => row.branch === "accept_withdraw" && row.phase !== "before_consent");

    expect(notExecuted).toHaveLength(4);
    expect(notExecuted.every((row) => row.status === "incomplete" && row.causeCode === NOT_EXECUTED)).toBe(true);
    expect(coverage.find((row) => row.branch === "reject" && row.phase === "rejected")?.causeCode).toBe("capture_observation_incomplete");
  });

  it("la causa de captura de la rama sigue siendo la de siempre y la captura no se marca completa", () => {
    const facts = createPublicAuditBaselineCaptureBundleV2(capture()).deterministicFacts;

    expect(facts.captureComplete).toBe(false);
    expect(facts.captureCauseCode).toBe("capture_observation_incomplete");
    expect(facts.branches[0].phases[1]?.checkpoints[0]?.causeCode).toBe("capture_observation_incomplete");
  });
});
