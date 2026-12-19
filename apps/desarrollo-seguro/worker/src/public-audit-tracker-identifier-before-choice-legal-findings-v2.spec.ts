import { describe, expect, it } from "vitest";
import type { PublicAuditPublishedEvidenceV1 } from "@desarrolloseguro/core";
import { evaluatePublicAuditLegalFindingsV2 } from "./public-audit-legal-findings-v2.js";
import { evaluatePublicAuditTrackerIdentifierBeforeChoiceLegalFindingsV2 } from "./public-audit-tracker-identifier-before-choice-legal-findings-v2.js";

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

describe("tracker identifier before choice legal findings (accredited: stored or both)", () => {
  it.each([
    ["stored", "t-s"],
    ["both", "t-b"],
  ] as const)("accredits a finding for proof %s with the LSSI consequence, source and fact group", (proof, row) => {
    const result = evaluatePublicAuditTrackerIdentifierBeforeChoiceLegalFindingsV2([measurement(), transmission(row, "example-ads", proof)], ids());
    expect(result.findings).toEqual([expect.objectContaining({
      findingCode: "tracking_identifier_before_choice", classification: "legal", status: "accredited", certainty: "confirmed", severity: "grave",
      evidenceRefs: [row, MEASUREMENT], sourceRefs: ["es-lssi"], legalBasisRefs: ["es-lssi"],
    })]);
    expect(result.factGroups).toEqual([expect.objectContaining({
      causalRuleRef: "tracker_identifier_before_choice_v1", findingIds: [result.findings[0]!.findingId], evidenceRefs: [row, MEASUREMENT],
    })]);
    expect(result.legalConsequences).toEqual([expect.objectContaining({
      findingId: result.findings[0]!.findingId, conductCode: "tracker_identifier_without_consent",
    })]);
    expect(result.sources).toEqual([expect.objectContaining({ sourceRef: "es-lssi", version: "es-lssi-v1" })]);
  });

  it("accredits nothing for repeated-only rows, unmeasured states, exempt providers or rows outside before_consent", () => {
    const empty = { findings: [], factGroups: [], legalConsequences: [], sources: [] };
    expect(evaluatePublicAuditTrackerIdentifierBeforeChoiceLegalFindingsV2([measurement(), transmission("t", "example-ads", "repeated")], ids())).toEqual(empty);
    expect(evaluatePublicAuditTrackerIdentifierBeforeChoiceLegalFindingsV2([measurement("not_measured_budget"), transmission("t", "example-ads", "stored")], ids())).toEqual(empty);
    expect(evaluatePublicAuditTrackerIdentifierBeforeChoiceLegalFindingsV2([measurement(), transmission("t", "matomo-cloud", "both")], ids())).toEqual(empty);
    expect(evaluatePublicAuditTrackerIdentifierBeforeChoiceLegalFindingsV2(
      [measurement(), { ...transmission("t", "example-ads", "stored"), phase: "rejected" } as PublicAuditPublishedEvidenceV1], ids(),
    )).toEqual(empty);
  });

  it("merges the accredited finding and its consequence into the combined legal findings, leaving the repeated candidate apart", () => {
    const combined = evaluatePublicAuditLegalFindingsV2(EMPTY_RUN, ids(), [
      measurement(), transmission("t-s", "example-ads", "stored"), transmission("t-r", "example-heatmap", "repeated"),
    ]);
    expect(combined.findings.map(({ findingCode, status }) => ({ findingCode, status }))).toEqual([
      { findingCode: "tracking_identifier_before_choice", status: "accredited" },
      { findingCode: "tracking_identifier_candidate_repeated", status: "candidate" },
    ]);
    expect(combined.legalConsequences).toHaveLength(1);
    expect(combined.sources).toEqual([expect.objectContaining({ sourceRef: "es-lssi" })]);
  });
});
