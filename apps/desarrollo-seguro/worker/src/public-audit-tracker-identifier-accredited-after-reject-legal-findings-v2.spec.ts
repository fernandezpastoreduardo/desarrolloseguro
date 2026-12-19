import { describe, expect, it } from "vitest";
import { evaluatePublicAuditTrackerIdentifierAccreditedAfterRejectLegalFindingsV2 } from "./public-audit-tracker-identifier-accredited-after-reject-legal-findings-v2.js";
import { evaluatePublicAuditLegalFindingsV2 } from "./public-audit-legal-findings-v2.js";
import type { PublicAuditPublishedEvidenceV1 } from "@desarrolloseguro/core";

const AT = "2026-12-18T10:00:00.000Z";
const MEASUREMENT = "r-m-1";
const measurement = (status = "measured", phase = "rejected"): PublicAuditPublishedEvidenceV1 =>
  ({ evidenceRef: phase === "rejected" ? MEASUREMENT : "b-m", type: "identifier_measurement", phase, observedAt: AT, status, completedProofs: status === "measured" ? ["stored"] : [] }) as PublicAuditPublishedEvidenceV1;
const transmission = (evidenceRef: string, providerId: string, proof: string, phase = "rejected"): PublicAuditPublishedEvidenceV1 =>
  ({ evidenceRef, type: "identifier_transmission", phase, observedAt: AT, providerId, proof }) as PublicAuditPublishedEvidenceV1;

let next = 0;
const createId = () => {
  next += 1;
  return `00000000-0000-4000-8000-${String(next).padStart(12, "0")}`;
};

describe("hallazgo acreditado tras rechazar (worker)", () => {
  it("produces one accredited legal finding with its fact group, consequence and LSSI source", () => {
    const result = evaluatePublicAuditTrackerIdentifierAccreditedAfterRejectLegalFindingsV2([
      measurement(), transmission("r-t", "google-analytics", "stored"),
    ], createId);
    expect(result.findings).toEqual([expect.objectContaining({
      findingCode: "tracking_identifier_after_reject", status: "accredited", phase: "rejected", certainty: "confirmed",
      evidenceRefs: ["r-t", MEASUREMENT],
    })]);
    expect(result.factGroups).toEqual([expect.objectContaining({
      causalRuleRef: "tracker_identifier_accredited_after_reject_v1", evidenceRefs: ["r-t", MEASUREMENT],
    })]);
    expect(result.legalConsequences).toEqual([expect.objectContaining({ conductCode: "tracker_identifier_after_reject" })]);
    expect(result.sources.map(({ sourceRef }) => sourceRef)).toEqual(["es-lssi"]);
  });

  it("produces nothing from before-choice rows, unmeasured states, or repeated-only rows", () => {
    expect(evaluatePublicAuditTrackerIdentifierAccreditedAfterRejectLegalFindingsV2([
      measurement("measured", "before_consent"), transmission("b-t", "google-analytics", "stored", "before_consent"),
    ], createId).findings).toEqual([]);
    expect(evaluatePublicAuditTrackerIdentifierAccreditedAfterRejectLegalFindingsV2([
      measurement("not_measured_budget"), transmission("r-t", "google-analytics", "stored"),
    ], createId).findings).toEqual([]);
    expect(evaluatePublicAuditTrackerIdentifierAccreditedAfterRejectLegalFindingsV2([
      measurement(), transmission("r-t", "google-analytics", "repeated"),
    ], createId).findings).toEqual([]);
  });

  it("is merged into the report-level legal findings next to the other rules", () => {
    const merged = evaluatePublicAuditLegalFindingsV2(
      { deterministicMeasurements: { evidence: [] } } as never,
      createId,
      [measurement(), transmission("r-t", "google-analytics", "stored")],
    );
    expect(merged.findings.map(({ findingCode }) => findingCode)).toContain("tracking_identifier_after_reject");
    expect(merged.legalConsequences.map(({ conductCode }) => conductCode)).toContain("tracker_identifier_after_reject");
  });
});
