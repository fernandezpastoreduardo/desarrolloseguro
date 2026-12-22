import { calculatePublicAuditRubricV2, parsePublicAuditPublicReportV2, type PublicAuditPublishedReportV2 } from "@desarrolloseguro/core";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";

/**
 * Informe V2 validado por el parser real con un hecho técnico acreditado (certificado TLS caducado, como lo publica el
 * motor: clasificación técnica, sin base legal ni fuentes) y `scoreV3` provisional con tope 50 cuyo
 * `appliedCapFindingRef` apunta a ese hecho. El informe lo pinta dentro del plegable de hechos técnicos.
 */
export function technicalCapReportWithScoreV3(): PublicAuditPublishedReportV2 {
  const base = structuredClone(publicAuditReportV2Fixture("complete")) as unknown as Record<string, unknown> & {
    findings: Array<Record<string, unknown>>;
    factGroups: Array<{ factGroupRef: string; findingIds: string[]; evidenceRefs: string[] }>;
    evidence: Array<{ evidenceRef: string }>;
    sources: Array<{ sourceRef: string }>;
  };
  const finding = base.findings[0] as Record<string, unknown> & { findingId: string };
  Object.assign(finding, {
    findingCode: "tls_certificate_expired", classification: "technical", phase: "before_consent",
    severity: "grave", certainty: "confirmed", sourceRefs: [], legalBasisRefs: [],
  });
  const rubric = calculatePublicAuditRubricV2({
    essentialObservationStatus: "complete", findings: [finding as never],
    factGroups: base.factGroups.map(({ factGroupRef, findingIds, evidenceRefs }) => ({ factGroupRef, findingIds, evidenceRefs })),
    evidenceRefs: base.evidence.map(({ evidenceRef }) => evidenceRef),
    sourceRefs: base.sources.map(({ sourceRef }) => sourceRef),
  });
  Object.assign(base, {
    rubric,
    rubricVersion: rubric.rubricVersion,
    score: {
      policyVersion: "public-audit-score-v2", rubricVersion: rubric.rubricVersion, state: "scored", value: rubric.score,
      reasonCodes: [], severityCaps: rubric.severityCaps,
    },
    scoreV3: {
      score: 50, unavailableReason: null, appliedCap: 50, coverage: 85, completeness: "partial", provisional: true,
      resolvedChecks: 17, totalChecks: 20, appliedCapFindingRef: finding.findingId,
    },
  });
  return parsePublicAuditPublicReportV2(base);
}
