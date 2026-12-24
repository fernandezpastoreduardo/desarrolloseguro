import { describe, expect, it } from "vitest";
import {
  examinedAddressSchemeForFindingCodeV1,
  fillPublicAuditExaminedAddressV1,
  resolvePublicAuditFindingCopyV1,
} from "./public-audit-published-copy-v1.js";
import { PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1 } from "./public-audit-causal-rule-catalog-v1.js";
import {
  PUBLIC_AUDIT_TLS_CERTIFICATE_FINDING_CODES_V1,
  PUBLIC_AUDIT_TLS_CERTIFICATE_RULE_V1,
  classifyTlsCertificateFactV1,
  evaluatePublicAuditTlsCertificateFindingV1,
  evaluatePublicAuditTlsTechnicalCapV1,
} from "./public-audit-tls-certificate-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";

const FINDING_ID = "11111111-1111-4111-8111-111111111111";
const tls = (evidenceRef: string, certificate: string, hostnameMatch: string, branch = "reject", phase = "before_consent") => ({
  kind: "tls", evidenceRef, branch, phase, checkpoint: "initial", certificate, hostnameMatch,
});
const run = (...evidence: unknown[]) =>
  ({ deterministicMeasurements: { evidence } }) as unknown as PublicAuditRunV2;

describe("TLS certificate findings", () => {
  it.each([
    ["expired", "unknown", "tls_certificate_expired"],
    ["self_signed", "unknown", "tls_certificate_self_signed"],
    ["valid", "mismatch", "tls_certificate_hostname_mismatch"],
    ["invalid", "unknown", "tls_certificate_not_verifiable"],
    ["valid", "match", null],
    ["unknown", "unknown", null],
  ] as const)("classifies certificate=%s hostnameMatch=%s as %s", (certificate, hostnameMatch, code) => {
    expect(classifyTlsCertificateFactV1({ certificate, hostnameMatch })).toBe(code);
  });

  it("credits one confirmed technical finding without legal basis, citing every branch that proves it", () => {
    const finding = evaluatePublicAuditTlsCertificateFindingV1(
      run(tls("a", "expired", "unknown"), tls("b", "expired", "unknown", "accept_withdraw")), FINDING_ID);
    expect(finding).toEqual({
      findingId: FINDING_ID, findingCode: "tls_certificate_expired", classification: "technical",
      phase: "before_consent", status: "accredited", severity: "grave", certainty: "confirmed",
      evidenceRefs: ["a", "b"], sourceRefs: [], legalBasisRefs: [],
    });
  });

  it("credits nothing for a healthy or unmeasured TLS fact, or one measured after a consent action", () => {
    expect(evaluatePublicAuditTlsCertificateFindingV1(run(tls("a", "valid", "match")), FINDING_ID)).toBeNull();
    expect(evaluatePublicAuditTlsCertificateFindingV1(run(), FINDING_ID)).toBeNull();
    expect(evaluatePublicAuditTlsCertificateFindingV1(
      run(tls("a", "expired", "unknown", "reject", "rejected")), FINDING_ID)).toBeNull();
  });

  it("registers the rule and a reviewed copy for every finding code", () => {
    expect(PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1).toContain(PUBLIC_AUDIT_TLS_CERTIFICATE_RULE_V1);
    for (const code of PUBLIC_AUDIT_TLS_CERTIFICATE_FINDING_CODES_V1) {
      expect(resolvePublicAuditFindingCopyV1(code).title).not.toBe("Hallazgo sin descripción disponible");
    }
  });
});

const TITLE = "El certificado TLS del sitio no es válido para la conexión observada";
const DESCRIPTION_PATTERN =
  /^Durante el análisis, la conexión HTTPS a \[dirección examinada\] no pudo validarse correctamente: [^.]+\. El resultado describe la conexión observada por la herramienta y no determina por sí solo la existencia de una infracción legal\.$/u;

describe("TLS certificate approved literals (dictamen 24 §1.4)", () => {
  it.each(PUBLIC_AUDIT_TLS_CERTIFICATE_FINDING_CODES_V1)("publishes the approved title and description for %s", (code) => {
    const copy = resolvePublicAuditFindingCopyV1(code);
    expect(copy.title).toBe(TITLE);
    expect(copy.description).toMatch(DESCRIPTION_PATTERN);
    expect(`${copy.title} ${copy.description}`).not.toMatch(/incumplimiento|inseguro|vulnerable/iu);
  });

  it("completes the examined address as https and leaves no placeholder", () => {
    const { description } = resolvePublicAuditFindingCopyV1("tls_certificate_expired");
    const filled = fillPublicAuditExaminedAddressV1(description, "sitio.example", examinedAddressSchemeForFindingCodeV1("tls_certificate_expired"));
    expect(filled).toContain("la conexión HTTPS a https://sitio.example/ no pudo validarse correctamente");
    expect(filled).not.toContain("[dirección examinada]");
  });

  it("keeps the HTTP address for findings that are not certificate findings", () => {
    expect(examinedAddressSchemeForFindingCodeV1("https_redirect_missing")).toBe("http");
    expect(examinedAddressSchemeForFindingCodeV1("tls_certificate_expired")).toBe("https");
  });
});

describe("TLS certificate technical cap gate (dictamen 24 §1.3)", () => {
  const NOT_OBSERVABLE = ["other_host_not_correct", "not_secondary_path_only", "navigation_certificate_not_valid"];

  it("does not apply the cap to a reproduced expired certificate while the other-host, path and navigation conditions are unobservable", () => {
    const decision = evaluatePublicAuditTlsTechnicalCapV1(
      run(tls("a", "expired", "unknown", "reject"), tls("b", "expired", "unknown", "accept_withdraw")),
      { findingCode: "tls_certificate_expired", evidenceRefs: ["a", "b"] });
    expect(decision).toEqual({ applies: false, unmetConditions: NOT_OBSERVABLE });
  });

  it("lists the reproduction condition when only one branch measured the failure", () => {
    const decision = evaluatePublicAuditTlsTechnicalCapV1(
      run(tls("a", "expired", "unknown", "reject")), { findingCode: "tls_certificate_expired", evidenceRefs: ["a"] });
    expect(decision.applies).toBe(false);
    expect(decision.unmetConditions).toContain("reproduced_on_examined_host");
  });

  it("never caps codes without an approved matrix cap", () => {
    for (const code of ["tls_certificate_self_signed", "tls_certificate_hostname_mismatch", "tls_certificate_not_verifiable"]) {
      const decision = evaluatePublicAuditTlsTechnicalCapV1(
        run(tls("a", "expired", "unknown", "reject"), tls("b", "expired", "unknown", "accept_withdraw")),
        { findingCode: code, evidenceRefs: ["a", "b"] });
      expect(decision.unmetConditions).toContain("approved_in_matrix");
    }
  });

  it("lists https_not_authenticable when the referenced facts do not show the finding code", () => {
    const decision = evaluatePublicAuditTlsTechnicalCapV1(
      run(tls("a", "valid", "match", "reject"), tls("b", "expired", "unknown", "accept_withdraw")),
      { findingCode: "tls_certificate_expired", evidenceRefs: ["a", "b"] });
    expect(decision.unmetConditions).toContain("https_not_authenticable");
  });

  it("does not count facts measured after a consent action", () => {
    const decision = evaluatePublicAuditTlsTechnicalCapV1(
      run(tls("a", "expired", "unknown", "reject", "rejected"), tls("b", "expired", "unknown", "accept_withdraw", "rejected")),
      { findingCode: "tls_certificate_expired", evidenceRefs: ["a", "b"] });
    expect(decision.unmetConditions).toEqual(expect.arrayContaining(["reproduced_on_examined_host", "https_not_authenticable"]));
  });
});

