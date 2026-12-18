import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1 } from "./public-audit-causal-rule-catalog-v1.js";
import { validatePublicAuditCausalGroupV1 } from "./public-audit-causal-validation-v1.js";
import { parsePublicAuditFindingsV1 } from "./public-audit-findings-v1.js";
import { resolvePublicAuditFindingCopyV1 } from "./public-audit-published-copy-v1.js";
import type { PublicAuditPublishedEvidenceV1 } from "./public-audit-published-report-evidence-v1.js";
import {
  PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_CONDUCT_CODE_V1,
  buildPublicAuditTrackerIdentifierBeforeChoiceLegalConsequenceV1,
} from "./public-audit-tracker-identifier-before-choice-legal-basis-v1.js";
import {
  PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_FINDING_CODE_V1,
  PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_RULE_V1,
  buildPublicAuditTrackerIdentifierBeforeChoiceFindingV1,
  collectPublicAuditTrackerIdentifierBeforeChoiceGroupsV1,
  evaluatePublicAuditTrackerIdentifierBeforeChoiceFindingsV1,
} from "./public-audit-tracker-identifier-before-choice-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";

const AT = "2026-12-18T10:00:00.000Z";
const FINDING_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_FINDING_ID = "22222222-2222-4222-8222-222222222222";
const MEASUREMENT_REF = "m-1";

const measurement = (status: "measured" | "not_measured_budget" | "not_measured_failed" = "measured", evidenceRef = MEASUREMENT_REF) =>
  ({ evidenceRef, type: "identifier_measurement", phase: "before_consent", observedAt: AT, status }) as PublicAuditPublishedEvidenceV1;
const transmission = (evidenceRef: string, providerId: string, proof: "stored" | "repeated" | "both" = "stored", phase = "before_consent") =>
  ({ evidenceRef, type: "identifier_transmission", phase, observedAt: AT, providerId, proof }) as PublicAuditPublishedEvidenceV1;
const idFor = (group: { providerId: string }) => group.providerId === "example-ads" ? OTHER_FINDING_ID : FINDING_ID;

describe("tracker identifier transmitted before choice (C3b-2)", () => {
  it("accredits one legal finding per curated provider of a measured observation, citing its row and the measurement", () => {
    const findings = evaluatePublicAuditTrackerIdentifierBeforeChoiceFindingsV1([
      measurement(), transmission("t-ads", "example-ads", "repeated"), transmission("t-an", "example-analytics", "both"),
    ], idFor);
    expect(findings).toEqual([
      buildPublicAuditTrackerIdentifierBeforeChoiceFindingV1(OTHER_FINDING_ID, ["t-ads", MEASUREMENT_REF]),
      buildPublicAuditTrackerIdentifierBeforeChoiceFindingV1(FINDING_ID, ["t-an", MEASUREMENT_REF]),
    ]);
    expect(findings[0]).toEqual({
      findingId: OTHER_FINDING_ID,
      findingCode: "tracking_identifier_transmitted_before_choice",
      classification: "legal",
      phase: "before_consent",
      status: "accredited",
      severity: "grave",
      certainty: "confirmed",
      evidenceRefs: ["t-ads", MEASUREMENT_REF],
      sourceRefs: ["es-lssi"],
      legalBasisRefs: ["es-lssi"],
    });
  });

  it.each([
    ["budget", measurement("not_measured_budget")],
    ["failed", measurement("not_measured_failed")],
  ])("produces no finding when the measurement is %s, even with provider rows", (_label, row) => {
    expect(evaluatePublicAuditTrackerIdentifierBeforeChoiceFindingsV1([row, transmission("t", "example-ads", "stored")], idFor))
      .toEqual([]);
  });

  it("produces no finding without a measurement row, without provider rows, or with a second measurement", () => {
    expect(evaluatePublicAuditTrackerIdentifierBeforeChoiceFindingsV1([transmission("t", "example-ads")], idFor)).toEqual([]);
    expect(evaluatePublicAuditTrackerIdentifierBeforeChoiceFindingsV1([measurement()], idFor)).toEqual([]);
    expect(evaluatePublicAuditTrackerIdentifierBeforeChoiceFindingsV1(
      [measurement(), { ...measurement(), evidenceRef: "m-2" }, transmission("t", "example-ads")], idFor,
    )).toEqual([]);
  });

  it("ignores transmission rows outside before_consent and exempt providers", () => {
    const rows = [
      measurement(), transmission("t-rejected", "example-ads", "stored", "rejected"),
      transmission("t-gtm", "google-tag-manager"), transmission("t-matomo", "matomo-cloud", "both"),
    ];
    expect(collectPublicAuditTrackerIdentifierBeforeChoiceGroupsV1(rows)).toEqual([]);
  });

  it("keeps the proof of each provider in its group, without any value or fingerprint field", () => {
    const groups = collectPublicAuditTrackerIdentifierBeforeChoiceGroupsV1([measurement(), transmission("t", "example-ads", "both")]);
    expect(groups).toEqual([{ providerId: "example-ads", proof: "both", evidenceRefs: ["t", MEASUREMENT_REF] }]);
    expect(JSON.stringify(groups)).not.toMatch(/value|fingerprint|salt|hmac/iu);
  });

  it("registers the rule in the causal allowlist and a provisional, stable copy", () => {
    expect(PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1).toContain(PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_RULE_V1);
    const copy = resolvePublicAuditFindingCopyV1(PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_FINDING_CODE_V1);
    expect(copy.title).toBe("Incumplimiento legal acreditado: identificador del terminal transmitido a un proveedor de seguimiento sin consentimiento");
    expect(copy.description).toContain("incumple el artículo 22.2 de la LSSI.");
    expect(copy.description).toContain("Calificación legal: infracción leve, artículo 38.4.g de la LSSI.");
    expect(copy.description).toContain("Multa máxima legal: 30.000 €, conforme al artículo 39.1.c.");
    expect(copy.description).not.toMatch(/valor del|huella|hmac|cookie concreta/iu);
  });

  it("reuses the rule A legal provisions and changes only the conduct code", () => {
    const consequence = buildPublicAuditTrackerIdentifierBeforeChoiceLegalConsequenceV1(FINDING_ID);
    expect(consequence.conductCode).toBe(PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_CONDUCT_CODE_V1);
    expect(consequence.conductCode).toBe("tracker_identifier_transmitted");
    expect(consequence.provisions).toHaveLength(1);
    expect(consequence.provisions[0]).toMatchObject({
      lawCode: "es-lssi", article: "38.4.g", classification: "administrative_offence",
      competentAuthority: { code: "aepd" },
      sanction: { maximumAmount: 30_000, minimumAmount: null, currency: "EUR" },
    });
  });

  describe("causal validation", () => {
    const evidence = [measurement(), transmission("t-ads", "example-ads", "repeated")];
    const finding = buildPublicAuditTrackerIdentifierBeforeChoiceFindingV1(OTHER_FINDING_ID, ["t-ads", MEASUREMENT_REF]);
    const group = {
      factGroupRef: "tracker-identifier-before-choice-1", causalRuleRef: PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_RULE_V1,
      findingIds: [OTHER_FINDING_ID], evidenceRefs: ["t-ads", MEASUREMENT_REF],
    };
    const context = (rows = evidence, findings = [finding]) => ({
      run: { deterministicMeasurements: { evidence: [] } } as unknown as PublicAuditRunV2,
      evidence: rows,
      findings: parsePublicAuditFindingsV1(findings, { evidenceRefs: ["t-ads", MEASUREMENT_REF], sourceRefs: ["es-lssi"] }),
    }) as unknown as Parameters<typeof validatePublicAuditCausalGroupV1>[1];

    it("accepts a finding that corresponds to a measured provider row", () => {
      expect(validatePublicAuditCausalGroupV1(group, context())).toBe(true);
    });

    it("rejects a finding whose measurement is not measured, or whose provider row is missing", () => {
      expect(validatePublicAuditCausalGroupV1(group, context([measurement("not_measured_budget"), transmission("t-ads", "example-ads")])))
        .toBe(false);
      expect(validatePublicAuditCausalGroupV1(group, context([measurement()]))).toBe(false);
    });

    it("rejects a group that cites rows other than the finding's, or a finding of another rule", () => {
      expect(validatePublicAuditCausalGroupV1({ ...group, evidenceRefs: ["t-ads"] }, context())).toBe(false);
      expect(validatePublicAuditCausalGroupV1({ ...group, causalRuleRef: "tracker_storage_before_choice_v1" }, context())).toBe(false);
    });
  });
});
