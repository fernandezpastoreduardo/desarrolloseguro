import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1 } from "./public-audit-causal-rule-catalog-v1.js";
import { validatePublicAuditCausalGroupV1 } from "./public-audit-causal-validation-v1.js";
import { parsePublicAuditFindingsV1 } from "./public-audit-findings-v1.js";
import {
  PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1,
  removePublicAuditLegalConsequenceBlockV1,
  resolvePublicAuditFindingCopyV1,
} from "./public-audit-published-copy-v1.js";
import type { PublicAuditPublishedEvidenceV1 } from "./public-audit-published-report-evidence-v1.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";
import { buildPublicAuditTrackerStorageLegalConsequenceV1 } from "./public-audit-tracker-storage-legal-basis-v1.js";
import {
  PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_RULE_V1,
  buildPublicAuditTrackerIdentifierBeforeChoiceFindingV1,
  buildPublicAuditTrackerIdentifierBeforeChoiceLegalConsequenceV1,
  collectPublicAuditTrackerIdentifierBeforeChoiceGroupsV1,
  evaluatePublicAuditTrackerIdentifierBeforeChoiceFindingsV1,
} from "./public-audit-tracker-identifier-before-choice-v1.js";
import { collectPublicAuditTrackerIdentifierCandidateGroupsV1 } from "./public-audit-tracker-identifier-candidate-before-choice-v1.js";

const AT = "2026-12-18T10:00:00.000Z";
const FINDING_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_FINDING_ID = "22222222-2222-4222-8222-222222222222";
const MEASUREMENT_REF = "m-1";

const measurement = (status: "measured" | "not_measured_budget" | "not_measured_failed" = "measured", evidenceRef = MEASUREMENT_REF, completedProofs: ("stored" | "repeated")[] = status === "measured" ? ["stored", "repeated"] : []) =>
  ({ evidenceRef, type: "identifier_measurement", phase: "before_consent", observedAt: AT, status , completedProofs }) as PublicAuditPublishedEvidenceV1;
const transmission = (evidenceRef: string, providerId: string, proof: "stored" | "repeated" | "both" = "stored", phase = "before_consent") =>
  ({ evidenceRef, type: "identifier_transmission", phase, observedAt: AT, providerId, proof }) as PublicAuditPublishedEvidenceV1;
const idFor = (group: { providerId: string }) => group.providerId === "example-ads" ? OTHER_FINDING_ID : FINDING_ID;

describe("tracker identifier before choice (accredited, stored or both)", () => {
  it("accredits one finding per provider whose proof includes stored, citing its row and the measurement", () => {
    const findings = evaluatePublicAuditTrackerIdentifierBeforeChoiceFindingsV1([
      measurement(), transmission("t-ads", "example-ads", "stored"), transmission("t-an", "example-analytics", "both"),
    ], idFor);
    expect(findings).toEqual([
      buildPublicAuditTrackerIdentifierBeforeChoiceFindingV1(OTHER_FINDING_ID, ["t-ads", MEASUREMENT_REF]),
      buildPublicAuditTrackerIdentifierBeforeChoiceFindingV1(FINDING_ID, ["t-an", MEASUREMENT_REF]),
    ]);
    expect(findings[0]).toEqual({
      findingId: OTHER_FINDING_ID,
      findingCode: "tracking_identifier_before_choice",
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

  it("never accredits a repeated-only provider: it stays a candidate", () => {
    const rows = [measurement(), transmission("t-rep", "example-ads", "repeated")];
    expect(collectPublicAuditTrackerIdentifierBeforeChoiceGroupsV1(rows)).toEqual([]);
    expect(collectPublicAuditTrackerIdentifierCandidateGroupsV1(rows)).toHaveLength(1);
  });

  it("gives each provider exactly one outcome: accredited for stored/both, candidate for repeated, never both", () => {
    const rows = [
      measurement(), transmission("t-s", "example-ads", "stored"), transmission("t-b", "example-analytics", "both"),
      transmission("t-r", "example-heatmap", "repeated"),
    ];
    const accredited = collectPublicAuditTrackerIdentifierBeforeChoiceGroupsV1(rows).map(({ providerId }) => providerId);
    const candidates = collectPublicAuditTrackerIdentifierCandidateGroupsV1(rows).map(({ providerId }) => providerId);
    expect(accredited).toEqual(["example-ads", "example-analytics"]);
    expect(candidates).toEqual(["example-heatmap"]);
    expect(accredited.filter((providerId) => candidates.includes(providerId))).toEqual([]);
  });

  it.each([
    ["budget", measurement("not_measured_budget")],
    ["failed", measurement("not_measured_failed")],
  ])("accredits nothing when the measurement is %s", (_label, row) => {
    expect(evaluatePublicAuditTrackerIdentifierBeforeChoiceFindingsV1([row, transmission("t", "example-ads", "stored")], idFor)).toEqual([]);
  });

  it("accredits nothing without a measurement, with a second measurement, outside before_consent, or for exempt providers", () => {
    expect(evaluatePublicAuditTrackerIdentifierBeforeChoiceFindingsV1([transmission("t", "example-ads")], idFor)).toEqual([]);
    expect(evaluatePublicAuditTrackerIdentifierBeforeChoiceFindingsV1(
      [measurement(), { ...measurement(), evidenceRef: "m-2" }, transmission("t", "example-ads")], idFor,
    )).toEqual([]);
    expect(collectPublicAuditTrackerIdentifierBeforeChoiceGroupsV1([
      measurement(), transmission("t-rejected", "example-ads", "stored", "rejected"),
      transmission("t-gtm", "google-tag-manager", "stored"), transmission("t-matomo", "matomo-cloud", "both"),
    ])).toEqual([]);
  });

  it("keeps no value or fingerprint field in the groups", () => {
    const groups = collectPublicAuditTrackerIdentifierBeforeChoiceGroupsV1([measurement(), transmission("t", "example-ads", "both")]);
    expect(groups).toEqual([{ providerId: "example-ads", proof: "both", evidenceRefs: ["t", MEASUREMENT_REF] }]);
    expect(JSON.stringify(groups)).not.toMatch(/value|fingerprint|salt|hmac/iu);
  });

  it("builds the same legal provisions as the storage rule A, with its own conduct code", () => {
    const consequence = buildPublicAuditTrackerIdentifierBeforeChoiceLegalConsequenceV1(FINDING_ID);
    const storage = buildPublicAuditTrackerStorageLegalConsequenceV1(FINDING_ID);
    expect(consequence).toEqual({ ...storage, conductCode: "tracker_identifier_without_consent" });
    expect(consequence.provisions[0]).toMatchObject({
      lawCode: "es-lssi", article: "38.4.g", actionRouteCode: "ex_officio_or_complaint",
      sanction: { maximumAmount: 30_000, minimumAmount: null },
    });
  });

  it("publishes the accredited copy with the reviewed title and text, and keeps the shared legal block at the end", () => {
    const copy = resolvePublicAuditFindingCopyV1("tracking_identifier_before_choice");
    expect(copy.title).toBe("Incumplimiento legal acreditado: acceso a identificadores de seguimiento sin consentimiento");
    expect(copy.description.startsWith("Durante la navegación analizada, sin haberse otorgado consentimiento, se acreditó el acceso a información del equipo terminal y la transmisión de un identificador a un proveedor para una finalidad de seguimiento no exenta. Este acceso sin consentimiento incumple el artículo 22.2 de la LSSI. ")).toBe(true);
    expect(copy.description.endsWith(` ${PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1}`)).toBe(true);
    expect(removePublicAuditLegalConsequenceBlockV1(copy.description)).not.toContain("Calificación legal");
  });

  it("is registered in the causal allowlist", () => {
    expect(PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1).toContain(PUBLIC_AUDIT_TRACKER_IDENTIFIER_BEFORE_CHOICE_RULE_V1);
  });

  describe("causal validation", () => {
    const evidence = [measurement(), transmission("t-ads", "example-ads", "stored")];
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

    it("accepts an accredited finding that corresponds to a measured stored provider row", () => {
      expect(validatePublicAuditCausalGroupV1(group, context())).toBe(true);
    });

    it("accepts a both row as well", () => {
      expect(validatePublicAuditCausalGroupV1(group, context([measurement(), transmission("t-ads", "example-ads", "both")]))).toBe(true);
    });

    it("rejects a finding whose provider row is repeated only, or whose measurement is not measured", () => {
      expect(validatePublicAuditCausalGroupV1(group, context([measurement(), transmission("t-ads", "example-ads", "repeated")]))).toBe(false);
      expect(validatePublicAuditCausalGroupV1(group, context([measurement("not_measured_budget"), transmission("t-ads", "example-ads", "stored")]))).toBe(false);
    });

    it("rejects an accredited finding that is downgraded to a candidate or cites other rows", () => {
      const candidate = { ...finding, status: "candidate" as const, certainty: "possible" as const, sourceRefs: [], legalBasisRefs: [] };
      expect(validatePublicAuditCausalGroupV1(group, context(evidence, [candidate]))).toBe(false);
      expect(validatePublicAuditCausalGroupV1({ ...group, evidenceRefs: ["t-ads"] }, context())).toBe(false);
    });
  });
});
