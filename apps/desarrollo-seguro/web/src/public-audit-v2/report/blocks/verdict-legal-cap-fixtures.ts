import { calculatePublicAuditRubricV2, parsePublicAuditPublicReportV2, type PublicAuditPublishedReportV2 } from "@desarrolloseguro/core";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";

const AT = "2026-12-10T12:00:00.000Z";

/**
 * Informe V2 validado por el parser real con un incumplimiento legal acreditado crítico (tope 39) y `scoreV3`
 * provisional con ese tope. `appliedCapFindingRef` apunta al hallazgo legal, que el informe pinta como tarjeta.
 */
export function legalCapReportWithScoreV3(overrides: Partial<NonNullable<PublicAuditPublishedReportV2["scoreV3"]>> = {}): PublicAuditPublishedReportV2 {
  const base = structuredClone(publicAuditReportV2Fixture("complete")) as unknown as Record<string, unknown> & {
    findings: Array<Record<string, unknown>>;
    sources: unknown[];
    factGroups: Array<{ factGroupRef: string; findingIds: string[]; evidenceRefs: string[] }>;
    evidence: Array<{ evidenceRef: string }>;
  };
  const finding = base.findings[0] as Record<string, unknown> & { findingId: string };
  Object.assign(finding, {
    findingCode: "tracking_before_consent", classification: "legal", severity: "critical",
    sourceRefs: ["eu-gdpr"], legalBasisRefs: ["eu-gdpr"],
  });
  base.summaryCode = "confirmed_legal_violation";
  base.sources.push({
    sourceRef: "eu-gdpr", version: "eu-gdpr-v1", kind: "legal_primary", issuer: "European Union",
    title: "General Data Protection Regulation", url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj",
    jurisdiction: "EU", language: "en", revision: "2016-05-04", license: "Official publication",
    retrievedAt: AT, reviewedAt: AT,
  });
  base.legalConsequences = [{
    findingId: finding.findingId, conductCode: "tracking_without_valid_consent", provisions: [{
      lawCode: "eu-gdpr", version: "eu-gdpr-v1", article: "6.1.a", classification: "infringement",
      competentAuthority: { code: "aepd", sourceRefs: ["eu-gdpr"] }, actionRouteCode: "ex_officio_or_complaint",
      sanction: { currency: "EUR", minimumAmount: 0, maximumAmount: 20_000_000, percentageOfTurnover: 4, conditionCodes: ["greater_of_fixed_or_turnover"] },
      sourceRefs: ["eu-gdpr"], reviewedAt: AT,
    }],
  }];
  const rubric = calculatePublicAuditRubricV2({
    essentialObservationStatus: "complete", findings: [finding as never],
    factGroups: base.factGroups.map(({ factGroupRef, findingIds, evidenceRefs }) => ({ factGroupRef, findingIds, evidenceRefs })),
    evidenceRefs: base.evidence.map(({ evidenceRef }) => evidenceRef),
    sourceRefs: [...(base.sources as Array<{ sourceRef: string }>).map(({ sourceRef }) => sourceRef)],
  });
  Object.assign(base, {
    rubric,
    rubricVersion: rubric.rubricVersion,
    score: {
      policyVersion: "public-audit-score-v2", rubricVersion: rubric.rubricVersion, state: "scored", value: rubric.score,
      reasonCodes: [], severityCaps: rubric.severityCaps,
    },
    scoreV3: {
      score: 39, unavailableReason: null, appliedCap: 39, coverage: 85, completeness: "partial", provisional: true,
      resolvedChecks: 17, totalChecks: 20, appliedCapFindingRef: finding.findingId, ...overrides,
    },
  });
  return parsePublicAuditPublicReportV2(base);
}
