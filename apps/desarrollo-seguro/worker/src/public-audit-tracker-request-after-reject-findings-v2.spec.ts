import { describe, expect, it } from "vitest";
import type { PublicAuditRunV2 } from "@desarrolloseguro/core";
import { evaluatePublicAuditLegalFindingsV2 } from "./public-audit-legal-findings-v2.js";
import { evaluatePublicAuditTrackerRequestAfterRejectFindingsV2 } from "./public-audit-tracker-request-after-reject-findings-v2.js";

const BEFORE_AT = "2026-12-17T10:00:05.000Z";
const AFTER_AT = "2026-12-17T10:00:08.000Z";
const ANALYTICS = { catalogVersion: "synthetic-catalog-v1", origin: "curated", providerId: "synthetic-analytics", category: "analytics" };
const request = (evidenceRef: string, changes: Record<string, unknown> = {}) => ({
  kind: "third_party_request", evidenceRef, branch: "reject", phase: "rejected", checkpoint: "after_action", observedAt: AFTER_AT,
  hostname: "stats.example.net", resourceType: "script", statusCode: 200, outcome: "completed", hasIdentifierParam: false,
  recognition: ANALYTICS, ...changes,
});
const measured = (...evidence: unknown[]) => ({ deterministicMeasurements: { evidence } }) as unknown as PublicAuditRunV2;
const ids = () => "11111111-1111-4111-8111-111111111111";

describe("evaluatePublicAuditTrackerRequestAfterRejectFindingsV2", () => {
  it("returns nothing when no rejected request qualifies", () => {
    expect(evaluatePublicAuditTrackerRequestAfterRejectFindingsV2(measured(request("ev", { recognition: null })), ids))
      .toEqual({ findings: [], factGroups: [] });
  });

  it("returns one candidate and its uncredited fact group, without legal consequences or sources", () => {
    const result = evaluatePublicAuditTrackerRequestAfterRejectFindingsV2(measured(request("ev-1"), request("ev-2")), ids);
    expect(result.findings).toEqual([expect.objectContaining({
      findingId: ids(), findingCode: "tracking_request_after_reject", status: "candidate", certainty: "possible",
      evidenceRefs: ["ev-1", "ev-2"], sourceRefs: [], legalBasisRefs: [],
    })]);
    expect(result.factGroups).toEqual([{
      factGroupRef: `tracker-request-after-reject-${ids()}`, causalRuleRef: "tracker_request_after_reject_v1",
      findingIds: [ids()], evidenceRefs: ["ev-1", "ev-2"],
    }]);
  });
});

describe("evaluatePublicAuditTrackerRequestAfterRejectFindingsV2 outcomes", () => {
  it("cites only the completed requests of a provider that also has blocked ones", () => {
    const result = evaluatePublicAuditTrackerRequestAfterRejectFindingsV2(measured(
      request("ev-blocked", { outcome: "blocked", statusCode: null }),
      request("ev-done"),
    ), ids);
    expect(result.findings).toEqual([expect.objectContaining({ findingCode: "tracking_request_after_reject", evidenceRefs: ["ev-done"] })]);
    expect(result.factGroups[0]).toMatchObject({ evidenceRefs: ["ev-done"], causalRuleRef: "tracker_request_after_reject_v1" });
  });

  it("publishes a blocked-only provider as an attempt candidate that cites its attempted rows", () => {
    const result = evaluatePublicAuditTrackerRequestAfterRejectFindingsV2(measured(
      request("ev-blocked", { outcome: "blocked", statusCode: null }),
      request("ev-failed", { outcome: "failed", statusCode: null }),
    ), ids);
    expect(result.findings).toEqual([expect.objectContaining({
      findingCode: "tracking_request_attempt_after_reject", status: "candidate", certainty: "possible",
      evidenceRefs: ["ev-blocked", "ev-failed"], sourceRefs: [], legalBasisRefs: [],
    })]);
    expect(result.factGroups).toEqual([{
      factGroupRef: `tracker-request-after-reject-${ids()}`, causalRuleRef: "tracker_request_after_reject_v1",
      findingIds: [ids()], evidenceRefs: ["ev-blocked", "ev-failed"],
    }]);
  });

  it("never emits both codes for the same provider", () => {
    const result = evaluatePublicAuditTrackerRequestAfterRejectFindingsV2(measured(
      request("ev-pending", { outcome: "pending", statusCode: null }),
      request("ev-done"),
    ), ids);
    expect(result.findings.map(({ findingCode }) => findingCode)).toEqual(["tracking_request_after_reject"]);
  });
});

describe("evaluatePublicAuditLegalFindingsV2 with the request rule", () => {
  it("adds the candidate without adding a legal source or a consequence", () => {
    let next = 0;
    const createId = () => `11111111-1111-4111-8111-${String(++next).padStart(12, "0")}`;
    const cookieAfter = {
      kind: "cookie", evidenceRef: "ev-cookie", branch: "reject", phase: "rejected", checkpoint: "after_action", observedAt: AFTER_AT,
      hostname: "stats.example.net", name: "_sa", secure: true, httpOnly: false, sameSite: "none", session: false,
      setBy: "unknown", firstParty: false, recognition: ANALYTICS,
    };
    const beforeRequest = request("ev-before", { phase: "before_consent", checkpoint: "initial", observedAt: BEFORE_AT });
    const result = evaluatePublicAuditLegalFindingsV2(measured(cookieAfter, request("ev-request"), beforeRequest), createId);
    expect(result.findings.map(({ findingCode, status }) => ({ findingCode, status }))).toEqual([
      { findingCode: "tracking_storage_appears_after_reject", status: "accredited" },
      { findingCode: "tracking_request_after_reject", status: "candidate" },
    ]);
    expect(result.sources).toHaveLength(1);
    expect(result.legalConsequences.map(({ findingId }) => findingId)).toEqual([
      result.findings[0]!.findingId,
    ]);
    expect(result.factGroups.map(({ causalRuleRef }) => causalRuleRef)).toEqual([
      "tracker_storage_after_reject_v1", "tracker_request_after_reject_v1",
    ]);
  });
});
