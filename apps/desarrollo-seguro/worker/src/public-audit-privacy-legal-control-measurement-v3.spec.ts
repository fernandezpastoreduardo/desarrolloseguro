import { describe, expect, it } from "vitest";
import type { PublicAuditPublishedEvidenceV1 } from "@desarrolloseguro/core";
import type { PublicAuditCaptureDeterministicFactsV2 } from "@desarrolloseguro/core";
import { measurePrivacyLegalControlsV3 } from "./public-audit-privacy-legal-control-measurement-v3.js";

const NONE = { P1: false, P2: false, P3: false, P4: false, L1: false, L2: false, L3: false };

/** Hechos mínimos: solo fases y su carga completa. Las listas de hallazgos no intervienen en la medición. */
function facts(phases: { reject?: string[]; acceptWithdraw?: string[]; incompleteRejected?: boolean }) {
  const phase = (name: string, browserLoadComplete = true) => ({
    phase: name, browserLoadComplete, cookies: [], webStorage: [], thirdPartyRequests: [],
  });
  return {
    branches: [
      {
        branch: "reject",
        phases: (phases.reject ?? []).map((name) => phase(name, !(phases.incompleteRejected === true && name === "rejected"))),
      },
      { branch: "accept_withdraw", phases: (phases.acceptWithdraw ?? []).map((name) => phase(name)) },
    ],
  } as unknown as PublicAuditCaptureDeterministicFactsV2;
}

const identifierMeasurement = (phase: "before_consent" | "rejected"): PublicAuditPublishedEvidenceV1 =>
  ({
    type: "identifier_measurement", phase, evidenceRef: `ident-${phase}`, completedProofs: ["stored"],
  }) as unknown as PublicAuditPublishedEvidenceV1;

describe("medición por regla de los controles P1–P4 y L1–L3 (sin hallazgo)", () => {
  it("sin fases ni mediciones no se mide ningún control", () => {
    expect(measurePrivacyLegalControlsV3({ evidence: [], facts: facts({}), nonExemptCookiesBeforeChoice: null })).toEqual(NONE);
  });

  it("una fase antes de elegir con carga completa mide L1, aunque no haya cookies", () => {
    expect(measurePrivacyLegalControlsV3({ evidence: [], facts: facts({ reject: ["before_consent"] }), nonExemptCookiesBeforeChoice: null }))
      .toEqual({ ...NONE, L1: true });
  });

  it("la medición de identificadores antes de elegir mide P1 sin hallazgo", () => {
    expect(measurePrivacyLegalControlsV3({
      evidence: [identifierMeasurement("before_consent")],
      facts: facts({ reject: ["before_consent"] }),
      nonExemptCookiesBeforeChoice: null,
    })).toEqual({ ...NONE, P1: true, L1: true });
  });

  it("la fase rechazada con carga completa mide P2, P4 y L2; con carga incompleta no mide nada de esa fase", () => {
    expect(measurePrivacyLegalControlsV3({
      evidence: [], facts: facts({ reject: ["before_consent", "rejected"] }), nonExemptCookiesBeforeChoice: null,
    })).toEqual({ ...NONE, P2: true, P4: true, L1: true, L2: true });
    expect(measurePrivacyLegalControlsV3({
      evidence: [], facts: facts({ reject: ["before_consent", "rejected"], incompleteRejected: true }), nonExemptCookiesBeforeChoice: null,
    })).toEqual({ ...NONE, L1: true });
  });

  it("la medición de identificadores tras rechazar mide P3", () => {
    expect(measurePrivacyLegalControlsV3({
      evidence: [identifierMeasurement("rejected")],
      facts: facts({ reject: ["before_consent", "rejected"] }),
      nonExemptCookiesBeforeChoice: null,
    })).toMatchObject({ P3: true, L1: true, L2: true });
  });

  it("L3 se mide solo cuando la señal de cookies no exentas antes de elegir está determinada", () => {
    expect(measurePrivacyLegalControlsV3({ evidence: [], facts: facts({}), nonExemptCookiesBeforeChoice: false }).L3).toBe(true);
    expect(measurePrivacyLegalControlsV3({ evidence: [], facts: facts({}), nonExemptCookiesBeforeChoice: true }).L3).toBe(true);
    expect(measurePrivacyLegalControlsV3({ evidence: [], facts: facts({}), nonExemptCookiesBeforeChoice: null }).L3).toBe(false);
  });
});
