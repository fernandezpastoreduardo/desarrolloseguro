import { describe, expect, it } from "vitest";
import type { PublicAuditPublishedEvidenceV1 } from "@desarrolloseguro/core";
import { evaluatePublicAuditLegalFindingsV2 } from "./public-audit-legal-findings-v2.js";
import { evaluatePublicAuditTrackerIdentifierCandidateFindingsV2 } from "./public-audit-tracker-identifier-candidate-before-choice-findings-v2.js";

const AT = "2026-12-18T10:00:00.000Z";
const MEASUREMENT = "m-1";
const measurement = (status: "measured" | "not_measured_budget" | "not_measured_failed" = "measured") =>
  ({ evidenceRef: MEASUREMENT, type: "identifier_measurement", phase: "before_consent", observedAt: AT, status }) as PublicAuditPublishedEvidenceV1;
const transmission = (evidenceRef: string, providerId: string, proof: "stored" | "repeated" | "both") =>
  ({ evidenceRef, type: "identifier_transmission", phase: "before_consent", observedAt: AT, providerId, proof }) as PublicAuditPublishedEvidenceV1;
const ids = () => {
  let next = 0;
  return () => `123e4567-e89b-42d3-a456-${String((next += 1)).padStart(12, "0")}`;
};
const EMPTY_RUN = { deterministicMeasurements: { evidence: [] } } as never;

describe("tracker identifier candidate before choice findings (C3b-2, candidato)", () => {
  it.each([
    ["stored", "tracking_identifier_candidate_stored"],
    ["repeated", "tracking_identifier_candidate_repeated"],
    ["both", "tracking_identifier_candidate_both"],
  ] as const)("produces a candidate with code for proof %s, citing the provider and measurement rows", (proof, code) => {
    const result = evaluatePublicAuditTrackerIdentifierCandidateFindingsV2([measurement(), transmission("t-ads", "example-ads", proof)], ids());
    expect(result.findings).toEqual([expect.objectContaining({
      findingCode: code, classification: "legal", status: "candidate", certainty: "possible", severity: "grave",
      evidenceRefs: ["t-ads", MEASUREMENT], sourceRefs: [], legalBasisRefs: [],
    })]);
    expect(result.factGroups).toEqual([expect.objectContaining({
      causalRuleRef: "tracker_identifier_candidate_before_choice_v1",
      findingIds: [result.findings[0]!.findingId],
      evidenceRefs: ["t-ads", MEASUREMENT],
    })]);
  });

  it.each([
    ["budget", measurement("not_measured_budget")],
    ["failed", measurement("not_measured_failed")],
  ])("produces no candidate when the measurement is %s, even with a stored provider row", (_label, row) => {
    expect(evaluatePublicAuditTrackerIdentifierCandidateFindingsV2([row, transmission("t", "example-ads", "stored")], ids()))
      .toEqual({ findings: [], factGroups: [] });
  });

  it("produces no change without identifier evidence", () => {
    expect(evaluatePublicAuditTrackerIdentifierCandidateFindingsV2([], ids())).toEqual({ findings: [], factGroups: [] });
    expect(evaluatePublicAuditLegalFindingsV2(EMPTY_RUN, ids(), [])).toEqual(evaluatePublicAuditLegalFindingsV2(EMPTY_RUN, ids()));
  });

  it("adds the candidate without any legal consequence or source to the combined findings", () => {
    const combined = evaluatePublicAuditLegalFindingsV2(EMPTY_RUN, ids(), [measurement(), transmission("t", "example-ads", "both")]);
    expect(combined.findings.map(({ findingCode, status }) => ({ findingCode, status }))).toEqual([
      { findingCode: "tracking_identifier_candidate_both", status: "candidate" },
    ]);
    expect(combined.legalConsequences).toEqual([]);
    expect(combined.sources).toEqual([]);
  });
});
