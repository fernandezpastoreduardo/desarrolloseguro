import { describe, expect, it } from "vitest";
import { resolvePublicAuditFindingCopyV1 } from "./public-audit-published-copy-v1.js";
import { PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1 } from "./public-audit-causal-rule-catalog-v1.js";
import {
  PUBLIC_AUDIT_TLS_CERTIFICATE_FINDING_CODES_V1,
  PUBLIC_AUDIT_TLS_CERTIFICATE_RULE_V1,
  classifyTlsCertificateFactV1,
  evaluatePublicAuditTlsCertificateFindingV1,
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
