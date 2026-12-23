import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1 } from "./public-audit-causal-rule-catalog-v1.js";
import { resolvePublicAuditFindingCopyV1 } from "./public-audit-published-copy-v1.js";
import {
  PUBLIC_AUDIT_COOKIE_FLAG_FINDING_CODES_V1,
  PUBLIC_AUDIT_COOKIE_FLAG_RULE_V1,
  evaluatePublicAuditCookieFlagFindingV1,
  evaluatePublicAuditCookieFlagFindingsV1,
  listPublicAuditCookieFlagCookieNamesV1,
} from "./public-audit-cookie-flags-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";

const cookie = (evidenceRef: string, changes: Record<string, unknown> = {}) => ({
  kind: "cookie", evidenceRef, branch: "reject", phase: "before_consent", checkpoint: "initial",
  name: `c-${evidenceRef}`, hostname: "example.org", secure: true, httpOnly: true, sameSite: "lax", session: true,
  setBy: "unknown", firstParty: true, recognition: null, observedAt: "2026-12-23T10:00:00.000Z", ...changes,
});
const run = (...evidence: unknown[]) => ({ deterministicMeasurements: { evidence } }) as unknown as PublicAuditRunV2;
const FINDING_ID = "11111111-1111-4111-8111-111111111111";

describe("cookie Secure flag findings", () => {
  it("credits a confirmed technical finding listing every insecure first-party cookie, without duplicates", () => {
    expect(evaluatePublicAuditCookieFlagFindingV1(
      run(cookie("a", { secure: false }), cookie("b", { secure: false, branch: "accept_withdraw" }), cookie("c")),
      "cookie_secure_flag_absent", FINDING_ID)).toEqual({
      findingId: FINDING_ID, findingCode: "cookie_secure_flag_absent", classification: "technical", phase: "before_consent",
      status: "accredited", severity: "low", certainty: "confirmed", evidenceRefs: ["a", "b"], sourceRefs: [], legalBasisRefs: [],
    });
  });

  it("credits nothing when the cookies are secure, third-party, post-consent, unmeasured or the code is unknown", () => {
    expect(evaluatePublicAuditCookieFlagFindingV1(run(cookie("a")), "cookie_secure_flag_absent", FINDING_ID)).toBeNull();
    expect(evaluatePublicAuditCookieFlagFindingV1(
      run(cookie("a", { secure: false, firstParty: false })), "cookie_secure_flag_absent", FINDING_ID)).toBeNull();
    expect(evaluatePublicAuditCookieFlagFindingV1(
      run(cookie("a", { secure: false, phase: "rejected", checkpoint: "after_action" })), "cookie_secure_flag_absent", FINDING_ID)).toBeNull();
    expect(evaluatePublicAuditCookieFlagFindingV1(run(), "cookie_secure_flag_absent", FINDING_ID)).toBeNull();
    expect(evaluatePublicAuditCookieFlagFindingV1(run(cookie("a", { secure: false })), "cookie_other_flag", FINDING_ID)).toBeNull();
  });

  it("returns the findings of the catalogue in order with distinct ids", () => {
    let n = 0;
    const findings = evaluatePublicAuditCookieFlagFindingsV1(run(cookie("a", { secure: false })), () => `id-${++n}`);
    expect(findings.map(({ findingCode }) => findingCode)).toEqual(["cookie_secure_flag_absent"]);
    expect(new Set(findings.map(({ findingId }) => findingId)).size).toBe(findings.length);
  });

  it("lists the affected cookies by name once each, while the finding keeps every measured row", () => {
    const rows = [
      cookie("a", { name: "session", secure: false }),
      cookie("b", { name: "session", secure: false, branch: "accept_withdraw" }),
      cookie("c", { name: "lang", secure: false }),
      cookie("d", { name: "lang", secure: false, branch: "accept_withdraw" }),
    ];
    const finding = evaluatePublicAuditCookieFlagFindingV1(run(...rows), "cookie_secure_flag_absent", FINDING_ID);
    expect(finding?.evidenceRefs).toEqual(["a", "b", "c", "d"]);
    expect(listPublicAuditCookieFlagCookieNamesV1(rows, finding?.evidenceRefs ?? [])).toEqual(["lang", "session"]);
  });

  it("ignores evidence rows outside the finding when listing names", () => {
    const rows = [cookie("a", { name: "session", secure: false }), cookie("b", { name: "other", secure: true })];
    expect(listPublicAuditCookieFlagCookieNamesV1(rows, ["a"])).toEqual(["session"]);
    expect(listPublicAuditCookieFlagCookieNamesV1(rows, ["missing"])).toEqual([]);
  });

  it("registers the rule and a reviewed copy for every code", () => {
    expect(PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1).toContain(PUBLIC_AUDIT_COOKIE_FLAG_RULE_V1);
    for (const code of PUBLIC_AUDIT_COOKIE_FLAG_FINDING_CODES_V1) {
      expect(resolvePublicAuditFindingCopyV1(code).title.length).toBeGreaterThan(0);
    }
  });
});
