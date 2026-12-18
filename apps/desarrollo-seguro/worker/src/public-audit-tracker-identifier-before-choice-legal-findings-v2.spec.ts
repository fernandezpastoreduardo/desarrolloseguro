import { describe, expect, it } from "vitest";
import type { PublicAuditPublishedEvidenceV1 } from "@desarrolloseguro/core";
import { evaluatePublicAuditLegalFindingsV2 } from "./public-audit-legal-findings-v2.js";
import { evaluatePublicAuditTrackerIdentifierBeforeChoiceLegalFindingsV2 } from "./public-audit-tracker-identifier-before-choice-legal-findings-v2.js";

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

describe("tracker identifier transmitted before choice findings (C3b-2)", () => {
  it.each([
    ["stored", "stored"],
    ["repeated", "repeated"],
    ["both", "both"],
  ] as const)("accredits a legal finding for proof %s and cites the provider and measurement rows", (_label, proof) => {
    const result = evaluatePublicAuditTrackerIdentifierBeforeChoiceLegalFindingsV2([
      measurement(), transmission("t-ads", "example-ads", proof),
    ], ids());
    expect(result.findings).toEqual([expect.objectContaining({
      classification: "legal", status: "accredited", certainty: "confirmed", severity: "grave",
      evidenceRefs: ["t-ads", MEASUREMENT], sourceRefs: ["es-lssi"], legalBasisRefs: ["es-lssi"],
    })]);
    expect(result.factGroups).toEqual([expect.objectContaining({
      causalRuleRef: "tracker_identifier_transmitted_before_choice_v1",
      findingIds: [result.findings[0]!.findingId],
      evidenceRefs: ["t-ads", MEASUREMENT],
    })]);
    expect(result.legalConsequences).toEqual([expect.objectContaining({ conductCode: "tracker_identifier_transmitted" })]);
    expect(result.sources.map(({ sourceRef }) => sourceRef)).toEqual(["es-lssi"]);
  });

  it.each([
    ["budget", measurement("not_measured_budget")],
    ["failed", measurement("not_measured_failed")],
  ])("produces no finding when the measurement is %s, even with a stored provider row", (_label, row) => {
    expect(evaluatePublicAuditTrackerIdentifierBeforeChoiceLegalFindingsV2([row, transmission("t", "example-ads", "stored")], ids()))
      .toEqual({ findings: [], factGroups: [], legalConsequences: [], sources: [] });
  });

  it("produces no change without identifier evidence", () => {
    expect(evaluatePublicAuditTrackerIdentifierBeforeChoiceLegalFindingsV2([], ids()))
      .toEqual({ findings: [], factGroups: [], legalConsequences: [], sources: [] });
    expect(evaluatePublicAuditLegalFindingsV2(EMPTY_RUN, ids())).toEqual(
      evaluatePublicAuditLegalFindingsV2(EMPTY_RUN, ids(), []),
    );
  });

  it("adds the identifier finding, its consequence and its source to the combined legal findings", () => {
    const combined = evaluatePublicAuditLegalFindingsV2(EMPTY_RUN, ids(), [measurement(), transmission("t", "example-ads", "both")]);
    expect(combined.findings.map(({ findingCode }) => findingCode)).toEqual(["tracking_identifier_transmitted_before_choice"]);
    expect(combined.legalConsequences.map(({ conductCode }) => conductCode)).toEqual(["tracker_identifier_transmitted"]);
    expect(combined.sources.map(({ sourceRef }) => sourceRef)).toEqual(["es-lssi"]);
  });
});
