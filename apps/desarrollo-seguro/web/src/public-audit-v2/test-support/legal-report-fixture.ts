import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { publicAuditReportV2Fixture } from "../report/public-audit-report-test-fixture.js";

export const FINDING_ID = "123e4567-e89b-42d3-a456-426614174201";
export const COOKIE_EVIDENCE_REF = "123e4567-e89b-42d3-a456-426614174211";
export const OBSERVED_AT = "2026-12-10T10:00:00.000Z";

/**
 * Presentation-only report: the public parser does not accept a legal finding without its measurement chain
 * (cookie rows plus causal validation), which is out of scope here. The findings section does not re-parse the DTO,
 * so the legal finding and its consequence are attached to a parser-valid report in memory.
 */
export type LegalVariant = {
  findingCode: string;
  phase: "before_consent" | "rejected";
  conductCode: string;
};
export const BEFORE_CHOICE_VARIANT: LegalVariant = {
  findingCode: "tracking_storage_before_choice", phase: "before_consent", conductCode: "tracker_storage_without_consent",
};

/** Aviso medido: sin él, las cookies antes de elegir de un informe antiguo salen «No concluyente» (dictamen 43 §2). */
export const MEASURED_CONSENT_NOTICE = {
  version: 1, visible: "yes", appearedAfterMs: 1200, observedMs: 6000, visibleWithoutScrolling: true,
  options: ["accept", "reject"], trackingOrder: "tracking_after_notice", loadsAgree: true,
} as const;

export function legalPresentationReport(
  observedAt: string | null = OBSERVED_AT,
  variant: LegalVariant = BEFORE_CHOICE_VARIANT,
): PublicAuditPublishedReportV2 {
  const base = publicAuditReportV2Fixture("complete");
  const cookieRow: Record<string, unknown> = { ...base.evidence[0], evidenceRef: COOKIE_EVIDENCE_REF, type: "cookie" };
  if (observedAt === null) delete cookieRow.observedAt;
  else cookieRow.observedAt = observedAt;
  return {
    ...base,
    consentNotice: MEASURED_CONSENT_NOTICE,
    evidence: [cookieRow, ...base.evidence.slice(1)],
    findings: base.findings.map((finding) => ({
      ...finding,
      findingCode: variant.findingCode,
      phase: variant.phase,
      classification: "legal",
      severity: "grave",
      evidenceRefs: [COOKIE_EVIDENCE_REF],
      sourceRefs: ["es-lssi"],
      legalBasisRefs: ["es-lssi"],
    })),
    sources: [...base.sources, {
      sourceRef: "es-lssi",
      version: "es-lssi-v1",
      kind: "legal_primary",
      issuer: "Boletín Oficial del Estado",
      title: "Ley 34/2002 (texto consolidado)",
      url: "https://www.boe.es/eli/es/l/2002/07/11/34/con",
      jurisdiction: "ES",
      language: "es",
      revision: "Consolidated text; informational consolidation",
      license: "not-stated-by-publisher",
      retrievedAt: "2026-12-10T12:00:00.000Z",
      reviewedAt: "2026-12-10T12:00:00.000Z",
    }],
    legalConsequences: [{
      findingId: FINDING_ID,
      conductCode: variant.conductCode,
      provisions: [{
        lawCode: "es-lssi",
        version: "es-lssi-v1",
        article: "38.4.g",
        classification: "administrative_offence",
        competentAuthority: { code: "aepd", sourceRefs: ["es-lssi"] },
        actionRouteCode: "ex_officio_or_complaint",
        sanction: {
          currency: "EUR",
          minimumAmount: null,
          maximumAmount: 30000,
          percentageOfTurnover: null,
          conditionCodes: ["not_specified_in_source"],
        },
        sourceRefs: ["es-lssi"],
        reviewedAt: "2026-12-10T12:00:00.000Z",
      }],
    }],
  } as unknown as PublicAuditPublishedReportV2;
}
