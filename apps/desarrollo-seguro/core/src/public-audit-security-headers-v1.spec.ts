import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1 } from "./public-audit-causal-rule-catalog-v1.js";
import { resolvePublicAuditFindingCopyV1 } from "./public-audit-published-copy-v1.js";
import {
  PUBLIC_AUDIT_SECURITY_HEADER_FINDING_CODES_V1,
  PUBLIC_AUDIT_SECURITY_HEADER_RULE_V1,
  evaluatePublicAuditSecurityHeaderFindingV1,
  evaluatePublicAuditSecurityHeaderFindingsV1,
} from "./public-audit-security-headers-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";

const ALL = { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true };
const headers = (evidenceRef: string, flags: Partial<typeof ALL>, branch = "reject", phase = "before_consent") => ({
  kind: "headers", evidenceRef, branch, phase, checkpoint: "initial", ...ALL, ...flags,
});
const run = (...evidence: unknown[]) => ({ deterministicMeasurements: { evidence } }) as unknown as PublicAuditRunV2;
const FINDING_ID = "11111111-1111-4111-8111-111111111111";

describe("absent security header findings", () => {
  it.each([
    ["hsts", "security_header_hsts_absent", "moderate"],
    ["csp", "security_header_csp_absent", "moderate"],
    ["nosniff", "security_header_nosniff_absent", "low"],
    ["frameProtection", "security_header_frame_protection_absent", "low"],
    ["referrerPolicy", "security_header_referrer_policy_absent", "low"],
  ] as const)("credits a confirmed technical %s finding with severity %s", (flag, code, severity) => {
    expect(evaluatePublicAuditSecurityHeaderFindingV1(
      run(headers("a", { [flag]: false }), headers("b", { [flag]: false }, "accept_withdraw")), code, FINDING_ID)).toEqual({
      findingId: FINDING_ID, findingCode: code, classification: "technical", phase: "before_consent",
      status: "accredited", severity, certainty: "confirmed", evidenceRefs: ["a", "b"], sourceRefs: [], legalBasisRefs: [],
    });
  });

  it("credits nothing when the headers are present, unmeasured, post-consent or the code is unknown", () => {
    expect(evaluatePublicAuditSecurityHeaderFindingV1(run(headers("a", {})), "security_header_hsts_absent", FINDING_ID)).toBeNull();
    expect(evaluatePublicAuditSecurityHeaderFindingV1(run(), "security_header_hsts_absent", FINDING_ID)).toBeNull();
    expect(evaluatePublicAuditSecurityHeaderFindingV1(
      run(headers("a", { hsts: false }, "reject", "rejected")), "security_header_hsts_absent", FINDING_ID)).toBeNull();
    expect(evaluatePublicAuditSecurityHeaderFindingV1(run(headers("a", { hsts: false })), "other", FINDING_ID)).toBeNull();
  });

  it("returns one finding per absent header with distinct ids, in catalogue order", () => {
    let n = 0;
    const findings = evaluatePublicAuditSecurityHeaderFindingsV1(
      run(headers("a", { csp: false, nosniff: false })), () => `id-${++n}`);
    expect(findings.map(({ findingCode }) => findingCode)).toEqual(["security_header_csp_absent", "security_header_nosniff_absent"]);
    expect(new Set(findings.map(({ findingId }) => findingId)).size).toBe(2);
  });

  it("registers the rule and a reviewed copy for every code", () => {
    expect(PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1).toContain(PUBLIC_AUDIT_SECURITY_HEADER_RULE_V1);
    for (const code of PUBLIC_AUDIT_SECURITY_HEADER_FINDING_CODES_V1) {
      expect(resolvePublicAuditFindingCopyV1(code).title.length).toBeGreaterThan(0);
    }
  });
});
