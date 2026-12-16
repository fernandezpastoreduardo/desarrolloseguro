import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1 } from "./public-audit-causal-rule-catalog-v1.js";
import { resolvePublicAuditFindingCopyV1 } from "./public-audit-published-copy-v1.js";
import { PUBLIC_AUDIT_DNS_NON_PUBLIC_RULE_V1, evaluatePublicAuditDnsNonPublicFindingV1 } from "./public-audit-dns-non-public-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";

const ID = "11111111-1111-4111-8111-111111111111";
const dns = (evidenceRef: string, changes: Record<string, unknown> = {}) => ({
  kind: "dns", evidenceRef, branch: "reject", phase: "before_consent", checkpoint: "initial", status: "resolved",
  addressClass: "contains_non_public", authorization: "blocked", ...changes,
});
const run = (...evidence: unknown[]) => ({ deterministicMeasurements: { evidence } }) as unknown as PublicAuditRunV2;

describe("DNS without public address finding", () => {
  it("credits one confirmed technical moderate finding citing both branches", () => {
    expect(evaluatePublicAuditDnsNonPublicFindingV1(run(dns("a"), dns("b", { branch: "accept_withdraw" })), ID)).toEqual({
      findingId: ID, findingCode: "dns_no_public_address", classification: "technical", phase: "before_consent",
      status: "accredited", severity: "moderate", certainty: "confirmed", evidenceRefs: ["a", "b"],
      sourceRefs: [], legalBasisRefs: [],
    });
  });

  it.each([
    ["public addresses", { addressClass: "all_public", authorization: "authorized" }],
    ["an unknown class", { addressClass: "unknown", authorization: "unknown" }],
    ["a failed resolution", { status: "resolution_failed", addressClass: "unknown" }],
    ["an unblocked non-public class", { authorization: "authorized" }],
    ["a later consent phase", { phase: "rejected" }],
  ])("credits nothing for %s", (_name, changes) => {
    expect(evaluatePublicAuditDnsNonPublicFindingV1(run(dns("a", changes)), ID)).toBeNull();
  });

  it("credits nothing without evidence and registers the rule and copy", () => {
    expect(evaluatePublicAuditDnsNonPublicFindingV1(run(), ID)).toBeNull();
    expect(PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1).toContain(PUBLIC_AUDIT_DNS_NON_PUBLIC_RULE_V1);
    expect(resolvePublicAuditFindingCopyV1("dns_no_public_address").title.length).toBeGreaterThan(0);
  });
});
