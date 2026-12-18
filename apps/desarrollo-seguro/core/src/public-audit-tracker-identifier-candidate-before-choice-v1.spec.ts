import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1 } from "./public-audit-causal-rule-catalog-v1.js";
import { validatePublicAuditCausalGroupV1 } from "./public-audit-causal-validation-v1.js";
import { parsePublicAuditFindingsV1 } from "./public-audit-findings-v1.js";
import { resolvePublicAuditFindingCopyV1 } from "./public-audit-published-copy-v1.js";
import type { PublicAuditPublishedEvidenceV1 } from "./public-audit-published-report-evidence-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";
import {
  PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_BEFORE_CHOICE_RULE_V1,
  PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_FINDING_CODES_V1,
  buildPublicAuditTrackerIdentifierCandidateFindingV1,
  collectPublicAuditTrackerIdentifierCandidateGroupsV1,
  evaluatePublicAuditTrackerIdentifierCandidateFindingsV1,
} from "./public-audit-tracker-identifier-candidate-before-choice-v1.js";

const AT = "2026-12-18T10:00:00.000Z";
const FINDING_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_FINDING_ID = "22222222-2222-4222-8222-222222222222";
const MEASUREMENT_REF = "m-1";

const measurement = (status: "measured" | "not_measured_budget" | "not_measured_failed" = "measured", evidenceRef = MEASUREMENT_REF) =>
  ({ evidenceRef, type: "identifier_measurement", phase: "before_consent", observedAt: AT, status }) as PublicAuditPublishedEvidenceV1;
const transmission = (evidenceRef: string, providerId: string, proof: "stored" | "repeated" | "both" = "stored", phase = "before_consent") =>
  ({ evidenceRef, type: "identifier_transmission", phase, observedAt: AT, providerId, proof }) as PublicAuditPublishedEvidenceV1;
const idFor = (group: { providerId: string }) => group.providerId === "example-ads" ? OTHER_FINDING_ID : FINDING_ID;

describe("tracker identifier candidate before choice (C3b-2, candidate)", () => {
  it("produces one candidate per provider with the code of its observed proof, citing its row and the measurement", () => {
    const findings = evaluatePublicAuditTrackerIdentifierCandidateFindingsV1([
      measurement(), transmission("t-ads", "example-ads", "repeated"), transmission("t-an", "example-analytics", "both"),
    ], idFor);
    expect(findings).toEqual([
      buildPublicAuditTrackerIdentifierCandidateFindingV1(OTHER_FINDING_ID, "tracking_identifier_candidate_repeated", ["t-ads", MEASUREMENT_REF]),
      buildPublicAuditTrackerIdentifierCandidateFindingV1(FINDING_ID, "tracking_identifier_candidate_both", ["t-an", MEASUREMENT_REF]),
    ]);
    expect(findings[0]).toEqual({
      findingId: OTHER_FINDING_ID,
      findingCode: "tracking_identifier_candidate_repeated",
      classification: "legal",
      phase: "before_consent",
      status: "candidate",
      severity: "grave",
      certainty: "possible",
      evidenceRefs: ["t-ads", MEASUREMENT_REF],
      sourceRefs: [],
      legalBasisRefs: [],
    });
  });

  it("maps each proof to its own code", () => {
    expect(PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_FINDING_CODES_V1).toEqual({
      stored: "tracking_identifier_candidate_stored",
      repeated: "tracking_identifier_candidate_repeated",
      both: "tracking_identifier_candidate_both",
    });
    const codes = ["stored", "repeated", "both"].map((proof) =>
      collectPublicAuditTrackerIdentifierCandidateGroupsV1([measurement(), transmission("t", "example-ads", proof as "stored")])[0]!.findingCode);
    expect(codes).toEqual(["tracking_identifier_candidate_stored", "tracking_identifier_candidate_repeated", "tracking_identifier_candidate_both"]);
  });

  it.each([
    ["budget", measurement("not_measured_budget")],
    ["failed", measurement("not_measured_failed")],
  ])("produces no candidate when the measurement is %s, even with a stored provider row", (_label, row) => {
    expect(evaluatePublicAuditTrackerIdentifierCandidateFindingsV1([row, transmission("t", "example-ads", "stored")], idFor)).toEqual([]);
  });

  it("produces no candidate without a measurement row, without provider rows, or with a second measurement", () => {
    expect(evaluatePublicAuditTrackerIdentifierCandidateFindingsV1([transmission("t", "example-ads")], idFor)).toEqual([]);
    expect(evaluatePublicAuditTrackerIdentifierCandidateFindingsV1([measurement()], idFor)).toEqual([]);
    expect(evaluatePublicAuditTrackerIdentifierCandidateFindingsV1(
      [measurement(), { ...measurement(), evidenceRef: "m-2" }, transmission("t", "example-ads")], idFor,
    )).toEqual([]);
  });

  it("ignores transmission rows outside before_consent and exempt providers", () => {
    const rows = [
      measurement(), transmission("t-rejected", "example-ads", "stored", "rejected"),
      transmission("t-gtm", "google-tag-manager"), transmission("t-matomo", "matomo-cloud", "both"),
    ];
    expect(collectPublicAuditTrackerIdentifierCandidateGroupsV1(rows)).toEqual([]);
  });

  it("keeps no value or fingerprint field in the groups", () => {
    const groups = collectPublicAuditTrackerIdentifierCandidateGroupsV1([measurement(), transmission("t", "example-ads", "both")]);
    expect(groups).toEqual([{
      providerId: "example-ads", proof: "both", findingCode: "tracking_identifier_candidate_both", evidenceRefs: ["t", MEASUREMENT_REF],
    }]);
    expect(JSON.stringify(groups)).not.toMatch(/value|fingerprint|salt|hmac/iu);
  });

  it("registers the rule in the causal allowlist and the three provisional-free candidate copies", () => {
    expect(PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1).toContain(PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_BEFORE_CHOICE_RULE_V1);
    const title = "Transmisión de un posible identificador de seguimiento sin consentimiento previo";
    expect(resolvePublicAuditFindingCopyV1("tracking_identifier_candidate_stored")).toMatchObject({
      title,
      description: "Durante la navegación analizada se observó la transmisión de un valor que coincide con información almacenada en el navegador. La evidencia disponible no acredita suficientemente el mecanismo de acceso al equipo terminal o su finalidad no exenta. No se atribuye una infracción legal.",
    });
    expect(resolvePublicAuditFindingCopyV1("tracking_identifier_candidate_repeated")).toMatchObject({
      title,
      description: "Durante la navegación analizada se observó la transmisión de un valor que se repite entre cargas y no se observó en un contexto limpio. La evidencia disponible no acredita suficientemente el mecanismo de acceso al equipo terminal o su finalidad no exenta. No se atribuye una infracción legal.",
    });
    expect(resolvePublicAuditFindingCopyV1("tracking_identifier_candidate_both")).toMatchObject({
      title,
      description: "Durante la navegación analizada se observó la transmisión de un valor que coincide con información almacenada en el navegador y que se repite entre cargas sin observarse en un contexto limpio. La evidencia disponible no acredita suficientemente el mecanismo de acceso al equipo terminal o su finalidad no exenta. No se atribuye una infracción legal.",
    });
    for (const code of ["stored", "repeated", "both"] as const) {
      const description = resolvePublicAuditFindingCopyV1(PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_FINDING_CODES_V1[code]).description;
      expect(description).not.toMatch(/artículo 22\.2|Calificación legal|Multa|sanción impuesta/iu);
      expect(description).toContain("No se atribuye una infracción legal.");
    }
  });

  describe("causal validation", () => {
    const evidence = [measurement(), transmission("t-ads", "example-ads", "repeated")];
    const finding = buildPublicAuditTrackerIdentifierCandidateFindingV1(OTHER_FINDING_ID, "tracking_identifier_candidate_repeated", ["t-ads", MEASUREMENT_REF]);
    const group = {
      factGroupRef: "tracker-identifier-candidate-1", causalRuleRef: PUBLIC_AUDIT_TRACKER_IDENTIFIER_CANDIDATE_BEFORE_CHOICE_RULE_V1,
      findingIds: [OTHER_FINDING_ID], evidenceRefs: ["t-ads", MEASUREMENT_REF],
    };
    const context = (rows = evidence, findings = [finding]) => ({
      run: { deterministicMeasurements: { evidence: [] } } as unknown as PublicAuditRunV2,
      evidence: rows,
      findings: parsePublicAuditFindingsV1(findings, { evidenceRefs: ["t-ads", MEASUREMENT_REF], sourceRefs: [] }),
    }) as unknown as Parameters<typeof validatePublicAuditCausalGroupV1>[1];

    it("accepts a candidate that corresponds to a measured provider row with its code", () => {
      expect(validatePublicAuditCausalGroupV1(group, context())).toBe(true);
    });

    it("rejects a candidate whose measurement is not measured, or whose provider row is missing", () => {
      expect(validatePublicAuditCausalGroupV1(group, context([measurement("not_measured_budget"), transmission("t-ads", "example-ads", "repeated")])))
        .toBe(false);
      expect(validatePublicAuditCausalGroupV1(group, context([measurement()]))).toBe(false);
    });

    it("rejects a candidate whose code does not match the observed proof, or that cites other rows", () => {
      const wrongCode = buildPublicAuditTrackerIdentifierCandidateFindingV1(OTHER_FINDING_ID, "tracking_identifier_candidate_both", ["t-ads", MEASUREMENT_REF]);
      expect(validatePublicAuditCausalGroupV1(group, context(evidence, [wrongCode]))).toBe(false);
      expect(validatePublicAuditCausalGroupV1({ ...group, evidenceRefs: ["t-ads"] }, context())).toBe(false);
    });
  });
});
