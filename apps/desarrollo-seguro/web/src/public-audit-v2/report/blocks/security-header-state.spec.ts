import { describe, expect, it } from "vitest";
import { describeControlEvidence, type ControlEvidence } from "./connection-security-evidence.js";
import { securityHeaderFindingDescription, securityHeaderFindingText, securityHeaderState } from "./security-header-state.js";
import type { PublicAuditReport } from "../report-block.js";

const HEADERS = {
  evidenceRef: "e1", type: "headers", phase: "before_consent", observedAt: "2026-12-25T10:00:00.000Z", hostname: "cubbe.es",
  statusCode: 200, hsts: false, nosniff: true, frameProtection: true, referrerPolicy: false, csp: false,
};
const finding = (findingCode: string) => ({ findingCode, evidenceRefs: ["e1"], acceptedVersions: [] }) as never;
const report = (row: object) => ({ hostname: "cubbe.es", evidence: [{ ...HEADERS, ...row }] }) as unknown as PublicAuditReport;
const CATALOG = "Deficiencia técnica leve: no se observó una política CSP aplicable en la respuesta examinada.";

describe("estados de una cabecera de seguridad", () => {
  it("distingue no existe, existe pero no protege y aplicable", () => {
    expect(securityHeaderState(false, false)).toBe("absent");
    expect(securityHeaderState(false, true)).toBe("present_not_effective");
    expect(securityHeaderState(true, true)).toBe("applicable");
    expect(securityHeaderState(false, undefined)).toBe("unknown_presence");
  });

  it("CSP que solo limita marcos: mantiene el literal aprobado y añade que existe y qué limita", () => {
    const text = securityHeaderFindingDescription(
      report({ cspPresent: true, cspDirectives: "frame-ancestors", hstsPresent: false, referrerPolicyPresent: false }),
      finding("security_header_csp_absent"), CATALOG,
    );
    expect(text.startsWith(CATALOG)).toBe(true);
    expect(text).toContain("Sí existe una cabecera Content-Security-Policy");
    expect(text).toContain("frame-ancestors");
  });

  it("CSP inexistente o informe antiguo: el texto del catálogo no cambia", () => {
    expect(securityHeaderFindingDescription(report({ cspPresent: false, cspDirectives: "", hstsPresent: false, referrerPolicyPresent: false }), finding("security_header_csp_absent"), CATALOG)).toBe(CATALOG);
    expect(securityHeaderFindingDescription(report({}), finding("security_header_csp_absent"), CATALOG)).toBe(CATALOG);
  });

  it("HSTS y Referrer-Policy que existen no se titulan como ausentes", () => {
    const present = report({ hstsPresent: true, referrerPolicyPresent: true, cspPresent: false, cspDirectives: "" });
    expect(securityHeaderFindingText(present, finding("security_header_hsts_absent"))?.title).toContain("existe");
    expect(securityHeaderFindingText(present, finding("security_header_referrer_policy_absent"))?.title).toContain("existe");
    const absent = report({ hstsPresent: false, referrerPolicyPresent: false, cspPresent: false, cspDirectives: "" });
    expect(securityHeaderFindingText(absent, finding("security_header_hsts_absent"))).toBeNull();
  });

  it("la evidencia técnica nombra el estado de cada cabecera sin decir ausente si existe", () => {
    const line = describeControlEvidence({
      ...HEADERS, kind: "headers", hstsPresent: true, referrerPolicyPresent: false, cspPresent: true, cspDirectives: "frame-ancestors",
    } as unknown as ControlEvidence);
    expect(line).toContain("Strict-Transport-Security existe pero no protege lo suficiente");
    expect(line).toContain("Referrer-Policy no existe");
    expect(line).toContain("Content-Security-Policy existe pero no protege lo suficiente (directivas: frame-ancestors)");
    expect(line).not.toContain("ausente");
  });
});
