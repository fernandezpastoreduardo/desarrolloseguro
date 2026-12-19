import { describe, expect, it } from "vitest";
import type { PublicAuditPublishedEvidenceV1 } from "@desarrolloseguro/core";
import { evaluatePublicAuditLegalFindingsV2 } from "./public-audit-legal-findings-v2.js";

/*
 * Orquestación de los hallazgos de identificadores: antes de elegir y tras rechazar sobre la misma observación. Un mismo
 * proveedor puede tener un hallazgo acreditado por fase (uno antes de elegir y otro tras rechazar) y, en la misma
 * observación, un candidato de otro proveedor. Cada hallazgo cita sus propias filas y su propia medición.
 */

const AT = "2026-12-18T10:00:00.000Z";
const BEFORE = "m-before";
const REJECTED = "m-rejected";
const EMPTY_RUN = { deterministicMeasurements: { evidence: [] } } as never;

const measurement = (evidenceRef: string, phase: "before_consent" | "rejected", status: "measured" | "not_measured_budget", completedProofs: Array<"stored" | "repeated">) =>
  ({ evidenceRef, type: "identifier_measurement", phase, observedAt: AT, status, completedProofs }) as PublicAuditPublishedEvidenceV1;
const transmission = (evidenceRef: string, phase: "before_consent" | "rejected", providerId: string, proof: "stored" | "repeated") =>
  ({ evidenceRef, type: "identifier_transmission", phase, observedAt: AT, providerId, proof }) as PublicAuditPublishedEvidenceV1;

const ids = () => {
  let next = 0;
  return () => `123e4567-e89b-42d3-a456-${String((next += 1)).padStart(12, "0")}`;
};

const sameProviderEvidence = (): PublicAuditPublishedEvidenceV1[] => [
  measurement(BEFORE, "before_consent", "measured", ["stored", "repeated"]),
  transmission("t-before-analytics", "before_consent", "example-analytics", "stored"),
  transmission("t-before-ads", "before_consent", "example-ads", "repeated"),
  measurement(REJECTED, "rejected", "measured", ["stored"]),
  transmission("t-rejected-analytics", "rejected", "example-analytics", "stored"),
];

describe("hallazgos de identificadores: mismo proveedor en dos fases y candidato en la misma observación", () => {
  it("keeps one accredited finding per phase for the same provider, each citing its own row and measurement", () => {
    const result = evaluatePublicAuditLegalFindingsV2(EMPTY_RUN, ids(), sameProviderEvidence());
    const accredited = result.findings.filter((finding) => finding.status === "accredited");

    expect(accredited.map((finding) => finding.findingCode).sort()).toEqual(["tracking_identifier_after_reject", "tracking_identifier_before_choice"]);
    const byCode = Object.fromEntries(accredited.map((finding) => [finding.findingCode, finding]));
    expect(byCode.tracking_identifier_before_choice!.evidenceRefs).toEqual(["t-before-analytics", BEFORE]);
    expect(byCode.tracking_identifier_before_choice!.phase).toBe("before_consent");
    expect(byCode.tracking_identifier_after_reject!.evidenceRefs).toEqual(["t-rejected-analytics", REJECTED]);
    expect(byCode.tracking_identifier_after_reject!.phase).toBe("rejected");
    expect(new Set(accredited.map((finding) => finding.findingId)).size).toBe(2);
  });

  it("keeps the repeated provider of the same observation as a candidate, apart from the accredited findings", () => {
    const result = evaluatePublicAuditLegalFindingsV2(EMPTY_RUN, ids(), sameProviderEvidence());
    const candidates = result.findings.filter((finding) => finding.status === "candidate");

    expect(candidates).toEqual([expect.objectContaining({
      findingCode: "tracking_identifier_candidate_repeated",
      evidenceRefs: ["t-before-ads", BEFORE],
      sourceRefs: [],
      legalBasisRefs: [],
    })]);
  });

  it("publishes one legal consequence per accredited finding, with its own conduct code, and one shared LSSI source", () => {
    const result = evaluatePublicAuditLegalFindingsV2(EMPTY_RUN, ids(), sameProviderEvidence());
    const accreditedIds = result.findings.filter((finding) => finding.status === "accredited").map((finding) => finding.findingId);

    expect(result.legalConsequences.map((consequence) => consequence.findingId).sort()).toEqual([...accreditedIds].sort());
    const conducts = result.legalConsequences.map((consequence) => consequence.conductCode).sort();
    expect(conducts).toEqual(["tracker_identifier_after_reject", "tracker_identifier_without_consent"]);
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0]).toMatchObject({ sourceRef: expect.any(String), version: expect.any(String) });
  });

  it("adds nothing from a rejected measurement that did not complete, and keeps the before-choice finding", () => {
    const evidence = [
      measurement(BEFORE, "before_consent", "measured", ["stored", "repeated"]),
      transmission("t-before-analytics", "before_consent", "example-analytics", "stored"),
      measurement(REJECTED, "rejected", "not_measured_budget", []),
    ];
    const result = evaluatePublicAuditLegalFindingsV2(EMPTY_RUN, ids(), evidence);

    expect(result.findings.map((finding) => finding.findingCode)).toEqual(["tracking_identifier_before_choice"]);
    expect(result.legalConsequences).toHaveLength(1);
  });
});
