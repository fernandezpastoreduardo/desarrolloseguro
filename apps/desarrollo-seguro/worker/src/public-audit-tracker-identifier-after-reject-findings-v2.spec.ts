import { describe, expect, it } from "vitest";
import type { PublicAuditRunV2 } from "@desarrolloseguro/core";
import { evaluatePublicAuditLegalFindingsV2 } from "./public-audit-legal-findings-v2.js";
import { evaluatePublicAuditTrackerIdentifierAfterRejectFindingsV2 } from "./public-audit-tracker-identifier-after-reject-findings-v2.js";

const BEFORE_AT = "2026-12-17T10:00:05.000Z";
const AFTER_AT = "2026-12-17T10:00:08.000Z";
const ANALYTICS = { catalogVersion: "synthetic-catalog-v1", origin: "curated", providerId: "synthetic-analytics", category: "analytics" };
const request = (evidenceRef: string, changes: Record<string, unknown> = {}) => ({
  kind: "third_party_request", evidenceRef, branch: "reject", phase: "rejected", checkpoint: "after_action", observedAt: AFTER_AT,
  hostname: "stats.example.net", resourceType: "script", statusCode: 200, outcome: "completed", hasIdentifierParam: true,
  recognition: ANALYTICS, ...changes,
});
const measured = (...evidence: unknown[]) => ({ deterministicMeasurements: { evidence } }) as unknown as PublicAuditRunV2;
const ids = () => "22222222-2222-4222-8222-222222222222";

describe("evaluatePublicAuditTrackerIdentifierAfterRejectFindingsV2", () => {
  it("returns nothing when no rejected request with an identifier qualifies", () => {
    expect(evaluatePublicAuditTrackerIdentifierAfterRejectFindingsV2(measured(request("ev", { hasIdentifierParam: false })), ids))
      .toEqual({ findings: [], factGroups: [] });
  });

  it("returns one candidate and its uncredited fact group, citing only the identifier rows", () => {
    const result = evaluatePublicAuditTrackerIdentifierAfterRejectFindingsV2(
      measured(request("ev-1"), request("ev-2", { hasIdentifierParam: false }), request("ev-3")), ids);
    expect(result.findings).toEqual([expect.objectContaining({
      findingId: ids(), findingCode: "tracking_identifier_request_after_reject", status: "candidate", certainty: "possible",
      evidenceRefs: ["ev-1", "ev-3"], sourceRefs: [], legalBasisRefs: [],
    })]);
    expect(result.factGroups).toEqual([{
      factGroupRef: `tracker-identifier-after-reject-${ids()}`, causalRuleRef: "tracker_identifier_after_reject_v1",
      findingIds: [ids()], evidenceRefs: ["ev-1", "ev-3"],
    }]);
  });
});

describe("evaluatePublicAuditLegalFindingsV2 with the identifier rule", () => {
  it("adds the identifier candidate next to the step-4 request candidate, without sources or consequences", () => {
    let next = 0;
    const createId = () => `11111111-1111-4111-8111-${String(++next).padStart(12, "0")}`;
    const plainRequest = request("ev-plain", { hasIdentifierParam: false });
    const identifierRequest = request("ev-identifier");
    const beforeRequest = request("ev-before", { phase: "before_consent", checkpoint: "initial", observedAt: BEFORE_AT });
    const result = evaluatePublicAuditLegalFindingsV2(measured(plainRequest, identifierRequest, beforeRequest), createId);
    expect(result.findings.map(({ findingCode, status }) => ({ findingCode, status }))).toEqual([
      { findingCode: "tracking_request_after_reject", status: "candidate" },
      { findingCode: "tracking_identifier_request_after_reject", status: "candidate" },
    ]);
    expect(result.sources).toEqual([]);
    expect(result.legalConsequences).toEqual([]);
    expect(result.factGroups.map(({ causalRuleRef }) => causalRuleRef)).toEqual([
      "tracker_request_after_reject_v1", "tracker_identifier_after_reject_v1",
    ]);
  });

  it("keeps the step-4 candidate complete when the same provider also has rows with an identifier", () => {
    const result = evaluatePublicAuditLegalFindingsV2(
      measured(request("ev-plain", { hasIdentifierParam: false }), request("ev-identifier")), () => ids());
    const byCode = Object.fromEntries(result.findings.map((finding) => [finding.findingCode, finding.evidenceRefs]));
    expect(byCode).toEqual({
      tracking_request_after_reject: ["ev-plain", "ev-identifier"],
      tracking_identifier_request_after_reject: ["ev-identifier"],
    });
  });
});
