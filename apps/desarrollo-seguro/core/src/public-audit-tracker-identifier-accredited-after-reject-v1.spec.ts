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
import {
  PUBLIC_AUDIT_TRACKER_IDENTIFIER_ACCREDITED_AFTER_REJECT_RULE_V1,
  buildPublicAuditTrackerIdentifierAccreditedAfterRejectFindingV1,
  buildPublicAuditTrackerIdentifierAccreditedAfterRejectLegalConsequenceV1,
  collectPublicAuditTrackerIdentifierAccreditedAfterRejectGroupsV1,
  evaluatePublicAuditTrackerIdentifierAccreditedAfterRejectFindingsV1,
} from "./public-audit-tracker-identifier-accredited-after-reject-v1.js";
import { collectPublicAuditTrackerIdentifierBeforeChoiceGroupsV1 } from "./public-audit-tracker-identifier-before-choice-v1.js";
import { buildPublicAuditTrackerIdentifierBeforeChoiceLegalConsequenceV1 } from "./public-audit-tracker-identifier-before-choice-v1.js";
import { collectPublicAuditTrackerIdentifierCandidateGroupsV1 } from "./public-audit-tracker-identifier-candidate-before-choice-v1.js";

const AT = "2026-12-18T10:00:00.000Z";
const FINDING_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_FINDING_ID = "22222222-2222-4222-8222-222222222222";
const MEASUREMENT_REF = "r-m-1";

const measurement = (status: "measured" | "not_measured_budget" | "not_measured_failed" = "measured", phase = "rejected", evidenceRef = MEASUREMENT_REF, completedProofs: ("stored" | "repeated")[] = status === "measured" ? ["stored", "repeated"] : []) =>
  ({ evidenceRef, type: "identifier_measurement", phase, observedAt: AT, status, completedProofs }) as PublicAuditPublishedEvidenceV1;
const transmission = (evidenceRef: string, providerId: string, proof: "stored" | "repeated" | "both" = "stored", phase = "rejected") =>
  ({ evidenceRef, type: "identifier_transmission", phase, observedAt: AT, providerId, proof }) as PublicAuditPublishedEvidenceV1;
const idFor = (group: { providerId: string }) => group.providerId === "example-ads" ? OTHER_FINDING_ID : FINDING_ID;

describe("tracker identifier accredited after reject (stored or both, phase rejected)", () => {
  it("accredits one finding per provider whose rejected-phase proof includes stored, citing its row and the rejected measurement", () => {
    const findings = evaluatePublicAuditTrackerIdentifierAccreditedAfterRejectFindingsV1([
      measurement(), transmission("t-ads", "example-ads", "stored"), transmission("t-an", "example-analytics", "both"),
    ], idFor);
    expect(findings).toEqual([
      buildPublicAuditTrackerIdentifierAccreditedAfterRejectFindingV1(OTHER_FINDING_ID, ["t-ads", MEASUREMENT_REF]),
      buildPublicAuditTrackerIdentifierAccreditedAfterRejectFindingV1(FINDING_ID, ["t-an", MEASUREMENT_REF]),
    ]);
    expect(findings[0]).toEqual({
      findingId: OTHER_FINDING_ID,
      findingCode: "tracking_identifier_after_reject",
      classification: "legal",
      phase: "rejected",
      status: "accredited",
      severity: "grave",
      certainty: "confirmed",
      evidenceRefs: ["t-ads", MEASUREMENT_REF],
      sourceRefs: ["es-lssi"],
      legalBasisRefs: ["es-lssi"],
    });
  });

  it("never accredits a repeated-only row after rejecting", () => {
    expect(collectPublicAuditTrackerIdentifierAccreditedAfterRejectGroupsV1([measurement(), transmission("t", "example-ads", "repeated")])).toEqual([]);
  });

  it("ignores the before_consent rows and the before_consent measurement, and is ignored by the before_consent rule", () => {
    const rows = [
      measurement("measured", "before_consent", "b-m"), transmission("b-t", "example-ads", "stored", "before_consent"),
      measurement(), transmission("r-t", "example-analytics", "stored"),
    ];
    expect(collectPublicAuditTrackerIdentifierAccreditedAfterRejectGroupsV1(rows)).toEqual([
      { providerId: "example-analytics", proof: "stored", evidenceRefs: ["r-t", MEASUREMENT_REF] },
    ]);
    expect(collectPublicAuditTrackerIdentifierBeforeChoiceGroupsV1(rows)).toEqual([
      { providerId: "example-ads", proof: "stored", evidenceRefs: ["b-t", "b-m"] },
    ]);
    expect(collectPublicAuditTrackerIdentifierCandidateGroupsV1(rows)).toEqual([]);
  });

  it.each([
    ["budget", measurement("not_measured_budget")],
    ["failed", measurement("not_measured_failed")],
  ])("accredits nothing when the rejected measurement is %s", (_label, row) => {
    expect(evaluatePublicAuditTrackerIdentifierAccreditedAfterRejectFindingsV1([row, transmission("t", "example-ads", "stored")], idFor)).toEqual([]);
  });

  it("accredits nothing without a rejected measurement, with two of them, or for exempt providers", () => {
    expect(evaluatePublicAuditTrackerIdentifierAccreditedAfterRejectFindingsV1([transmission("t", "example-ads")], idFor)).toEqual([]);
    expect(evaluatePublicAuditTrackerIdentifierAccreditedAfterRejectFindingsV1(
      [measurement(), { ...measurement(), evidenceRef: "r-m-2" }, transmission("t", "example-ads")], idFor,
    )).toEqual([]);
    expect(collectPublicAuditTrackerIdentifierAccreditedAfterRejectGroupsV1([
      measurement(), transmission("t-gtm", "google-tag-manager", "stored"), transmission("t-matomo", "matomo-cloud", "both"),
    ])).toEqual([]);
  });

  it("keeps no value or fingerprint field in the groups", () => {
    const groups = collectPublicAuditTrackerIdentifierAccreditedAfterRejectGroupsV1([measurement(), transmission("t", "example-ads", "both")]);
    expect(groups).toEqual([{ providerId: "example-ads", proof: "both", evidenceRefs: ["t", MEASUREMENT_REF] }]);
    expect(JSON.stringify(groups)).not.toMatch(/value|fingerprint|salt|hmac/iu);
  });

  it("uses the before-choice provisions with the after-reject conduct code", () => {
    const consequence = buildPublicAuditTrackerIdentifierAccreditedAfterRejectLegalConsequenceV1(FINDING_ID);
    expect(consequence).toEqual({
      ...buildPublicAuditTrackerIdentifierBeforeChoiceLegalConsequenceV1(FINDING_ID),
      conductCode: "tracker_identifier_after_reject",
    });
    expect(consequence.provisions[0]).toMatchObject({
      lawCode: "es-lssi", article: "38.4.g", actionRouteCode: "ex_officio_or_complaint",
      sanction: { maximumAmount: 30_000, minimumAmount: null },
    });
  });

  it("publishes the reviewed copy with the shared legal block at the end", () => {
    const copy = resolvePublicAuditFindingCopyV1("tracking_identifier_after_reject");
    expect(copy.title).toBe("Incumplimiento legal acreditado: acceso a identificadores de seguimiento tras rechazar el consentimiento");
    expect(copy.description.startsWith("Después de rechazar el consentimiento, se acreditó el acceso a información del equipo terminal y la transmisión de un identificador a un proveedor para una finalidad de seguimiento no exenta. Este acceso sin consentimiento incumple el artículo 22.2 de la LSSI. ")).toBe(true);
    expect(copy.description.endsWith(` ${PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1}`)).toBe(true);
    expect(removePublicAuditLegalConsequenceBlockV1(copy.description)).not.toContain("Calificación legal");
  });

  it("is registered in the causal allowlist", () => {
    expect(PUBLIC_AUDIT_CAUSAL_RULE_REFS_V1).toContain(PUBLIC_AUDIT_TRACKER_IDENTIFIER_ACCREDITED_AFTER_REJECT_RULE_V1);
  });

  describe("causal validation", () => {
    const evidence = [measurement(), transmission("t-ads", "example-ads", "stored")];
    const finding = buildPublicAuditTrackerIdentifierAccreditedAfterRejectFindingV1(OTHER_FINDING_ID, ["t-ads", MEASUREMENT_REF]);
    const group = {
      factGroupRef: "tracker-identifier-accredited-after-reject-1",
      causalRuleRef: PUBLIC_AUDIT_TRACKER_IDENTIFIER_ACCREDITED_AFTER_REJECT_RULE_V1,
      findingIds: [OTHER_FINDING_ID], evidenceRefs: ["t-ads", MEASUREMENT_REF],
    };
    const context = (rows = evidence, findings = [finding]) => ({
      run: { deterministicMeasurements: { evidence: [] } } as unknown as PublicAuditRunV2,
      evidence: rows,
      findings: parsePublicAuditFindingsV1(findings, { evidenceRefs: ["t-ads", MEASUREMENT_REF], sourceRefs: ["es-lssi"] }),
    }) as unknown as Parameters<typeof validatePublicAuditCausalGroupV1>[1];

    it("accepts an accredited after-reject finding that matches a measured rejected stored row", () => {
      expect(validatePublicAuditCausalGroupV1(group, context())).toBe(true);
    });

    it("accepts a both row too", () => {
      expect(validatePublicAuditCausalGroupV1(group, context([measurement(), transmission("t-ads", "example-ads", "both")]))).toBe(true);
    });

    it("rejects a repeated-only row, a non-measured measurement, or a before_consent row", () => {
      expect(validatePublicAuditCausalGroupV1(group, context([measurement(), transmission("t-ads", "example-ads", "repeated")]))).toBe(false);
      expect(validatePublicAuditCausalGroupV1(group, context([measurement("not_measured_budget"), transmission("t-ads", "example-ads", "stored")]))).toBe(false);
      expect(validatePublicAuditCausalGroupV1(group, context([
        measurement("measured", "before_consent"), transmission("t-ads", "example-ads", "stored", "before_consent"),
      ]))).toBe(false);
    });

    it("rejects a finding downgraded to a candidate or citing other rows", () => {
      const candidate = { ...finding, status: "candidate" as const, certainty: "possible" as const, sourceRefs: [], legalBasisRefs: [] };
      expect(validatePublicAuditCausalGroupV1(group, context(evidence, [candidate]))).toBe(false);
      expect(validatePublicAuditCausalGroupV1({ ...group, evidenceRefs: ["t-ads"] }, context())).toBe(false);
    });
  });
});
