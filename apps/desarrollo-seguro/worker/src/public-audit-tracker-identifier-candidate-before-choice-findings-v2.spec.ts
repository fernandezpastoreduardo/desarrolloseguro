import { describe, expect, it } from "vitest";
import type { PublicAuditPublishedEvidenceV1 } from "@desarrolloseguro/core";
import { evaluatePublicAuditLegalFindingsV2 } from "./public-audit-legal-findings-v2.js";
import { evaluatePublicAuditTrackerIdentifierCandidateFindingsV2 } from "./public-audit-tracker-identifier-candidate-before-choice-findings-v2.js";

const AT = "2026-12-18T10:00:00.000Z";
const MEASUREMENT = "m-1";
const measurement = (status: "measured" | "not_measured_budget" | "not_measured_failed" = "measured") =>
  ({ evidenceRef: MEASUREMENT, type: "identifier_measurement", phase: "before_consent", observedAt: AT, status, completedProofs: status === "measured" ? ["stored", "repeated"] : [] }) as PublicAuditPublishedEvidenceV1;
const transmission = (evidenceRef: string, providerId: string, proof: "stored" | "repeated" | "both") =>
  ({ evidenceRef, type: "identifier_transmission", phase: "before_consent", observedAt: AT, providerId, proof }) as PublicAuditPublishedEvidenceV1;
const ids = () => {
  let next = 0;
  return () => `123e4567-e89b-42d3-a456-${String((next += 1)).padStart(12, "0")}`;
};
const EMPTY_RUN = { deterministicMeasurements: { evidence: [] } } as never;

describe("tracker identifier candidate before choice findings (C3b-2, candidato: repeated)", () => {
  it("produces a candidate with the repeated code, citing the provider and measurement rows", () => {
    const result = evaluatePublicAuditTrackerIdentifierCandidateFindingsV2([measurement(), transmission("t-ads", "example-ads", "repeated")], ids());
    expect(result.findings).toEqual([expect.objectContaining({
      findingCode: "tracking_identifier_candidate_repeated", classification: "legal", status: "candidate", certainty: "possible", severity: "grave",
      evidenceRefs: ["t-ads", MEASUREMENT], sourceRefs: [], legalBasisRefs: [],
    })]);
    expect(result.factGroups).toEqual([expect.objectContaining({
      causalRuleRef: "tracker_identifier_candidate_before_choice_v1",
      findingIds: [result.findings[0]!.findingId],
      evidenceRefs: ["t-ads", MEASUREMENT],
    })]);
  });

  it("produces no candidate for stored or both: those providers are accredited instead", () => {
    expect(evaluatePublicAuditTrackerIdentifierCandidateFindingsV2(
      [measurement(), transmission("t-s", "example-ads", "stored"), transmission("t-b", "example-analytics", "both")], ids(),
    )).toEqual({ findings: [], factGroups: [] });
  });

  it.each([
    ["budget", measurement("not_measured_budget")],
    ["failed", measurement("not_measured_failed")],
  ])("produces no candidate when the measurement is %s, even with a repeated provider row", (_label, row) => {
    expect(evaluatePublicAuditTrackerIdentifierCandidateFindingsV2([row, transmission("t", "example-ads", "repeated")], ids()))
      .toEqual({ findings: [], factGroups: [] });
  });

  it("produces no change without identifier evidence", () => {
    expect(evaluatePublicAuditTrackerIdentifierCandidateFindingsV2([], ids())).toEqual({ findings: [], factGroups: [] });
    expect(evaluatePublicAuditLegalFindingsV2(EMPTY_RUN, ids(), [])).toEqual(evaluatePublicAuditLegalFindingsV2(EMPTY_RUN, ids()));
  });

  it("adds the repeated candidate without any legal consequence or source to the combined findings", () => {
    const combined = evaluatePublicAuditLegalFindingsV2(EMPTY_RUN, ids(), [measurement(), transmission("t", "example-ads", "repeated")]);
    expect(combined.findings.map(({ findingCode, status }) => ({ findingCode, status }))).toEqual([
      { findingCode: "tracking_identifier_candidate_repeated", status: "candidate" },
    ]);
    expect(combined.legalConsequences).toEqual([]);
    expect(combined.sources).toEqual([]);
  });
});
