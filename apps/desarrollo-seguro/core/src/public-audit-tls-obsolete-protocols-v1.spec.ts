import { describe, expect, it } from "vitest";
import { resolvePublicAuditFindingCopyV1 } from "./public-audit-published-copy-v1.js";
import { PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1 } from "./public-audit-causal-rule-catalog-v1.js";
import { validatePublicAuditCausalGroupV1 } from "./public-audit-causal-validation-v1.js";
import {
  PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOLS_FINDING_CODE_V1,
  PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOLS_RULE_V1,
  acceptedObsoleteTlsVersionsV1,
  evaluatePublicAuditTlsObsoleteProtocolsFindingV1,
  presentObsoleteProtocolFieldsV1,
} from "./public-audit-tls-obsolete-protocols-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";

const FINDING_ID = "11111111-1111-4111-8111-111111111111";
const HOST = "example.org";
const tls = (evidenceRef: string, flags: Record<string, boolean> = {}, branch = "reject", phase = "before_consent") => ({
  kind: "tls", evidenceRef, hostname: HOST, branch, phase, checkpoint: "initial",
  protocol: "TLSv1.2", certificate: "valid", hostnameMatch: "match", ...flags,
});
const run = (...evidence: unknown[]) =>
  ({ hostname: HOST, deterministicMeasurements: { evidence } }) as unknown as PublicAuditRunV2;

describe("TLS obsolete protocol finding", () => {
  it("credits one confirmed moderate technical finding when TLS 1.0 or 1.1 completes, without legal basis", () => {
    const finding = evaluatePublicAuditTlsObsoleteProtocolsFindingV1(
      run(tls("a", { tls10Accepted: true, tls11Accepted: false }), tls("b", { tls11Accepted: true })), FINDING_ID);
    expect(finding).toEqual({
      findingId: FINDING_ID, findingCode: "tls_obsolete_protocols_accepted", classification: "technical",
      phase: "before_consent", status: "accredited", severity: "moderate", certainty: "confirmed",
      evidenceRefs: ["a", "b"], sourceRefs: [], legalBasisRefs: [], acceptedVersions: ["TLS 1.0", "TLS 1.1"],
    });
  });

  it("lists only the accepted versions, in fixed order, as published labels", () => {
    expect(evaluatePublicAuditTlsObsoleteProtocolsFindingV1(
      run(tls("a", { tls11Accepted: true })), FINDING_ID)?.acceptedVersions).toEqual(["TLS 1.1"]);
    expect(evaluatePublicAuditTlsObsoleteProtocolsFindingV1(
      run(tls("a", { tls10Accepted: true })), FINDING_ID)?.acceptedVersions).toEqual(["TLS 1.0"]);
  });

  it("credits nothing when the obsolete versions are rejected, absent or measured after a consent action", () => {
    expect(evaluatePublicAuditTlsObsoleteProtocolsFindingV1(
      run(tls("a", { tls10Accepted: false, tls11Accepted: false })), FINDING_ID)).toBeNull();
    expect(evaluatePublicAuditTlsObsoleteProtocolsFindingV1(run(tls("a")), FINDING_ID)).toBeNull();
    expect(evaluatePublicAuditTlsObsoleteProtocolsFindingV1(run(), FINDING_ID)).toBeNull();
    expect(evaluatePublicAuditTlsObsoleteProtocolsFindingV1(
      run(tls("a", { tls10Accepted: true }, "reject", "rejected")), FINDING_ID)).toBeNull();
  });

  it("lists the accepted obsolete versions and rejects non-boolean flags", () => {
    expect(acceptedObsoleteTlsVersionsV1({ tls10Accepted: true, tls11Accepted: true })).toEqual(["TLSv1", "TLSv1.1"]);
    expect(acceptedObsoleteTlsVersionsV1({ tls11Accepted: true })).toEqual(["TLSv1.1"]);
    expect(acceptedObsoleteTlsVersionsV1({})).toEqual([]);
    expect(presentObsoleteProtocolFieldsV1({ tls10Accepted: true })).toEqual(["tls10Accepted"]);
    expect(presentObsoleteProtocolFieldsV1({ tls10Accepted: "yes" })).toBeNull();
  });

  it("registers the rule, the rule catalog and a reviewed copy", () => {
    expect(PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1).toContain(PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOLS_RULE_V1);
    expect(resolvePublicAuditFindingCopyV1(PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOLS_FINDING_CODE_V1, ["TLS 1.0"]).title)
      .not.toBe("Hallazgo sin descripción disponible");
  });

  it("publishes the lawyer-approved literals, filling the detected versions", () => {
    const code = PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOLS_FINDING_CODE_V1;
    expect(resolvePublicAuditFindingCopyV1(code, ["TLS 1.0", "TLS 1.1"])).toEqual({
      policyVersion: expect.any(String),
      title: "El servidor acepta versiones obsoletas de TLS",
      description: "Durante el análisis se comprobó que el servidor acepta conexiones mediante versiones obsoletas de TLS (TLS 1.0 y TLS 1.1), que no se recomiendan para proteger las comunicaciones actuales.",
    });
    expect(resolvePublicAuditFindingCopyV1(code, ["TLS 1.1"]).description).toContain("de TLS (TLS 1.1), que no");
  });

  it("refuses to publish the description without a closed list of accepted versions", () => {
    const code = PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOLS_FINDING_CODE_V1;
    expect(() => resolvePublicAuditFindingCopyV1(code)).toThrow("public_audit_tls_versions_missing");
    expect(() => resolvePublicAuditFindingCopyV1(code, [])).toThrow("public_audit_tls_versions_missing");
    expect(() => resolvePublicAuditFindingCopyV1(code, ["TLSv1"])).toThrow("public_audit_tls_versions_missing");
  });
});

describe("validation of the TLS obsolete protocol group", () => {
  const measuredEvidence = tls("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", { tls10Accepted: true, tls11Accepted: false });
  const finding = { findingId: FINDING_ID, findingCode: "tls_obsolete_protocols_accepted", classification: "technical",
    phase: "before_consent", status: "accredited", severity: "moderate", certainty: "confirmed",
    evidenceRefs: [measuredEvidence.evidenceRef], sourceRefs: [], legalBasisRefs: [], acceptedVersions: ["TLS 1.0"] };
  const group = { factGroupRef: "tls-obsolete-protocols-1", causalRuleRef: PUBLIC_AUDIT_TLS_OBSOLETE_PROTOCOLS_RULE_V1,
    findingIds: [FINDING_ID], evidenceRefs: [measuredEvidence.evidenceRef] };
  const publishedRow = { evidenceRef: measuredEvidence.evidenceRef, type: "tls", phase: "before_consent", hostname: HOST,
    protocol: "TLSv1.2", certificate: "valid", hostnameMatch: "match", tls10Accepted: true, tls11Accepted: false };
  const context = (changes: { finding?: object; published?: object; measured?: object } = {}) => ({
    findings: [{ ...finding, ...changes.finding }],
    evidence: [{ ...publishedRow, ...changes.published }],
    run: { hostname: HOST, deterministicMeasurements: { evidence: [{ ...measuredEvidence, ...changes.measured }] } },
  }) as never;

  it("accepts a finding that the measured TLS row proves", () => {
    expect(validatePublicAuditCausalGroupV1(group as never, context())).toBe(true);
  });

  it.each([
    ["a version that was not accepted", { measured: { tls10Accepted: false } }],
    ["a published flag that differs", { published: { tls10Accepted: false } }],
    ["a published flag removed", { published: { tls10Accepted: undefined } }],
    ["a wrong severity", { finding: { severity: "grave" } }],
    ["a version list that differs from the measurement", { finding: { acceptedVersions: ["TLS 1.1"] } }],
    ["a missing version list", { finding: { acceptedVersions: undefined } }],
    ["a legal classification", { finding: { classification: "legal" } }],
    ["another evidence type", { published: { type: "dns" } }],
  ])("rejects %s", (_name, changes) => {
    expect(validatePublicAuditCausalGroupV1(group as never, context(changes))).toBe(false);
  });
});
