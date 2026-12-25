import { describe, expect, it } from "vitest";
import { parsePublicAuditDiagnosticsV1 } from "./public-audit-diagnostics-v1.js";

// CUB2 C (lector): el informe público admite la limitación «dos controles candidatos a rechazar en el mismo gestor».
// Se declara sobre el control de consentimiento (DS-CONSENT-01) y solo con alcance `control`. Los informes sin ella
// siguen siendo válidos.

const base = { policyVersion: "public-audit-diagnostics-v1", diagnostics: [] } as const;
const AMBIGUITY = { code: "consent_reject_control_ambiguous", scope: "control", controlId: "DS-CONSENT-01" };

describe("public audit diagnostics v1: limitación de ambigüedad del rechazo (CUB2 C)", () => {
  it("acepta la limitación sobre el control de consentimiento", () => {
    expect(parsePublicAuditDiagnosticsV1({ ...base, limitations: [AMBIGUITY] }).limitations).toEqual([AMBIGUITY]);
  });

  it("rechaza la limitación con alcance run o phase", () => {
    expect(() => parsePublicAuditDiagnosticsV1({ ...base, limitations: [{ code: "consent_reject_control_ambiguous", scope: "run" }] }))
      .toThrow("public_audit_diagnostics_invalid");
    expect(() => parsePublicAuditDiagnosticsV1({
      ...base, limitations: [{ code: "consent_reject_control_ambiguous", scope: "phase", phase: "before_consent" }],
    })).toThrow("public_audit_diagnostics_invalid");
  });

  it("los informes sin la limitación siguen siendo válidos", () => {
    expect(parsePublicAuditDiagnosticsV1({ ...base, limitations: [] }).limitations).toEqual([]);
  });
});
