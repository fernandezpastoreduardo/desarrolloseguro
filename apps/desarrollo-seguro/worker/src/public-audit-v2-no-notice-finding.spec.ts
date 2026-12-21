import { describe, expect, it } from "vitest";
import {
  parsePublicAuditFindingsV1,
  parsePublicAuditPublishedLegalConsequencesV1,
  PUBLIC_AUDIT_SOURCES_V2,
  type PublicAuditRunV2,
} from "@desarrolloseguro/core";
import {
  allAbsentLoadsV2,
  allPresentFirstLoadV2,
  completeAbsenceFactsV2,
  INDETERMINATE_CAPTURE,
  classifiedLoadV2,
} from "./public-audit-v2-absence-fixtures.js";
import { combinePublicAuditV2Absence, type PublicAuditV2AbsenceCombinationInputV2 } from "./public-audit-v2-absence-combiner.js";
import { applyPublicAuditV2ScoreCaps } from "./public-audit-v2-absence-score-caps.js";
import type { PublicAuditLunaVisualInputV2 } from "./public-audit-v2-luna-visual-aggregate.js";
import {
  evaluatePublicAuditV2NoNoticeFindingsV2,
  PublicAuditV2NoNoticeFindingError,
  PUBLIC_AUDIT_V2_NO_NOTICE_FINDING_CODE,
  PUBLIC_AUDIT_V2_NO_NOTICE_RULE_REF,
} from "./public-audit-v2-no-notice-finding.js";
import { PUBLIC_AUDIT_V2_NO_NOTICE_COPY } from "./public-audit-v2-no-notice-copy.js";

const AT = "2026-12-21T10:00:05.000Z";
const ID = "11111111-1111-4111-8111-111111111111";
const ANALYTICS = { catalogVersion: "synthetic-catalog-v1", origin: "curated", providerId: "synthetic-analytics", category: "analytics" };
const row = (evidenceRef: string, changes: Record<string, unknown> = {}) => ({
  kind: "cookie", evidenceRef, branch: "reject", phase: "before_consent", checkpoint: "initial", observedAt: AT,
  hostname: "stats.example.net", name: "_sa", secure: true, httpOnly: false, sameSite: "none", session: false,
  setBy: "unknown", firstParty: false, recognition: ANALYTICS, ...changes,
});
const run = (...evidence: unknown[]) => ({ deterministicMeasurements: { evidence } }) as unknown as PublicAuditRunV2;

const ABSENT_VISUAL: PublicAuditLunaVisualInputV2 = { status: "analyzed", analysis: { loads: allAbsentLoadsV2(), stageBudgetExhausted: false } };
const PRESENT_VISUAL: PublicAuditLunaVisualInputV2 = { status: "analyzed", analysis: { loads: allPresentFirstLoadV2(), stageBudgetExhausted: false } };
const INDETERMINATE_VISUAL: PublicAuditLunaVisualInputV2 = {
  status: "analyzed",
  analysis: {
    loads: [
      classifiedLoadV2("load1", [INDETERMINATE_CAPTURE, INDETERMINATE_CAPTURE, INDETERMINATE_CAPTURE]),
      classifiedLoadV2("load2", [INDETERMINATE_CAPTURE, INDETERMINATE_CAPTURE, INDETERMINATE_CAPTURE]),
    ],
    stageBudgetExhausted: false,
  },
};

function absence(overrides: Partial<PublicAuditV2AbsenceCombinationInputV2> = {}): PublicAuditV2AbsenceCombinationInputV2 {
  return {
    deterministic: "absent_untruncated",
    trackingStorageBeforeChoice: false,
    facts: completeAbsenceFactsV2(),
    visual: ABSENT_VISUAL,
    ...overrides,
  };
}

const ACCREDITED_ROWS = [row("ev-reject"), row("ev-accept", { branch: "accept_withdraw" })];
const ids = () => ID;

function evaluate(input: PublicAuditV2AbsenceCombinationInputV2, rows: unknown[] = ACCREDITED_ROWS) {
  return evaluatePublicAuditV2NoNoticeFindingsV2({ combination: combinePublicAuditV2Absence(input), run: run(...rows) }, ids);
}

describe("hallazgo de ausencia de aviso con cookies no exentas", () => {
  it("publica un único hallazgo acreditado, grave internamente, con las evidencias medidas de la instalación", () => {
    const result = evaluate(absence());
    expect(result.findings).toEqual([{
      findingId: ID,
      findingCode: PUBLIC_AUDIT_V2_NO_NOTICE_FINDING_CODE,
      classification: "legal",
      phase: "before_consent",
      status: "accredited",
      severity: "grave",
      certainty: "confirmed",
      evidenceRefs: ["ev-reject", "ev-accept"],
      sourceRefs: ["es-lssi"],
      legalBasisRefs: ["es-lssi"],
    }]);
    expect(result.factGroups).toEqual([{
      factGroupRef: `no-notice-unexempt-cookies-${ID}`,
      causalRuleRef: PUBLIC_AUDIT_V2_NO_NOTICE_RULE_REF,
      findingIds: [ID],
      evidenceRefs: ["ev-reject", "ev-accept"],
    }]);
  });

  it("usa los textos literales del dictamen y la familia 22.2 sin cifras de otras normas", () => {
    const result = evaluate(absence());
    expect(result.copy).toEqual(PUBLIC_AUDIT_V2_NO_NOTICE_COPY);
    expect(result.sanctionFamilyRef).toBe("lssi-art-22-2");
  });

  it("describe la consecuencia legal como infracción leve con tope de 30.000 euros ante la AEPD", () => {
    const result = evaluate(absence());
    expect(result.legalConsequences).toEqual([{
      findingId: ID,
      conductCode: "unexempt_cookies_without_visible_consent",
      provisions: [expect.objectContaining({
        lawCode: "es-lssi",
        article: "38.4.g",
        classification: "administrative_offence",
        competentAuthority: { code: "aepd", sourceRefs: ["es-lssi"] },
        sanction: expect.objectContaining({ currency: "EUR", maximumAmount: 30_000, minimumAmount: null }),
      })],
    }]);
    expect(result.sources).toEqual([expect.objectContaining({ sourceRef: "es-lssi", version: "es-lssi-v1" })]);
  });

  it("supera los parsers reales de hallazgos y de consecuencias legales", () => {
    const result = evaluate(absence());
    const sources = [...PUBLIC_AUDIT_SOURCES_V2.sources];
    const findings = parsePublicAuditFindingsV1(structuredClone(result.findings), {
      evidenceRefs: ["ev-reject", "ev-accept"],
      sourceRefs: ["es-lssi"],
    });
    expect(parsePublicAuditPublishedLegalConsequencesV1(structuredClone(result.legalConsequences), findings, sources))
      .toEqual(result.legalConsequences);
  });

  it("agrupa filas de varios proveedores en un único hallazgo, sin duplicar la cuantía", () => {
    const other = { ...ANALYTICS, providerId: "synthetic-ads", category: "advertising" };
    const result = evaluate(absence(), [...ACCREDITED_ROWS, row("ev-other", { recognition: other, hostname: "ads.example.net" })]);
    expect(result.findings).toHaveLength(1);
    // Las referencias siguen el orden de proveedor de la regla A (ordenado por providerId): synthetic-ads antes que synthetic-analytics.
    expect(result.findings[0].evidenceRefs).toEqual(["ev-other", "ev-reject", "ev-accept"]);
    expect(result.legalConsequences).toHaveLength(1);
  });

  it("ignora filas no reconocidas, de otra fase o de proveedores exentos", () => {
    const gtm = { ...ANALYTICS, providerId: "google-tag-manager", category: "analytics" };
    const rows = [
      ...ACCREDITED_ROWS,
      row("ev-unrecognized", { recognition: null }),
      row("ev-after", { phase: "after_reject" }),
      row("ev-gtm", { recognition: gtm }),
    ];
    expect(evaluate(absence(), rows).findings[0].evidenceRefs).toEqual(["ev-reject", "ev-accept"]);
  });

  it("no produce hallazgo con cualquier otro estado del combinador", () => {
    const cases: Array<[string, PublicAuditV2AbsenceCombinationInputV2]> = [
      ["visual present", absence({ visual: PRESENT_VISUAL })],
      ["visual indeterminate", absence({ visual: INDETERMINATE_VISUAL })],
      ["sin instalación no exenta", absence({ facts: completeAbsenceFactsV2({ nonExemptCookiesBeforeChoice: 0 }) })],
      ["observación incompleta", absence({ facts: completeAbsenceFactsV2({ cleanProfile: false }) })],
      ["aviso detectado", absence({ deterministic: "notice_present_not_recognized" })],
    ];
    for (const [, input] of cases) {
      const result = evaluate(input);
      expect(result).toMatchObject({ findings: [], factGroups: [], legalConsequences: [], sources: [], copy: null, sanctionFamilyRef: null });
    }
  });

  it("rechaza un accredited_absence cuyas evidencias no existen en la medición", () => {
    expect(() => evaluate(absence(), [row("ev-unrecognized", { recognition: null })]))
      .toThrow(PublicAuditV2NoNoticeFindingError);
  });

  it("aplica los topes con Math.min: 39 solo, o 39 frente a 50 cuando la regla A también acredita", () => {
    const alone = evaluate(absence());
    expect(alone.scoreCaps).toEqual([{ source: "absence_without_visible_mechanism", value: 39 }]);
    expect(applyPublicAuditV2ScoreCaps(80, alone.scoreCaps)).toBe(39);

    const withRuleA = evaluate(absence({ trackingStorageBeforeChoice: true }));
    expect(withRuleA.scoreCaps.map(({ value }) => value)).toEqual([39, 50]);
    expect(applyPublicAuditV2ScoreCaps(80, withRuleA.scoreCaps)).toBe(39);
    expect(applyPublicAuditV2ScoreCaps(30, withRuleA.scoreCaps)).toBe(30);
  });

  it("expone los topes del combinador también cuando no hay hallazgo", () => {
    const result = evaluate(absence({ visual: PRESENT_VISUAL, trackingStorageBeforeChoice: true }));
    expect(result.findings).toEqual([]);
    expect(result.scoreCaps).toEqual([{ source: "tracking_storage_before_choice", value: 50 }]);
  });
});
