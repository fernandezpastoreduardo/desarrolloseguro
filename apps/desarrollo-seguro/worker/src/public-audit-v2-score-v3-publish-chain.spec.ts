/**
 * Recorrido integrado T6-0a: datos de evaluación V2 → `buildPublicAuditV2ScoreV3Input` → `assessPublicAuditScoreV3` →
 * `buildPublicAuditV2PublishedScoreV3` → `parseOptionalPublishedScoreV3V2` (el mismo parser que usa el informe).
 * Cada escenario deja la evidencia de cada etapa, del bloque publicado y del resultado del parser.
 */
import { describe, expect, it } from "vitest";
import { assessPublicAuditScoreV3, type ActiveFinding, type DimensionState } from "@desarrolloseguro/core/public-audit-rubric-v3-score";
import { parseOptionalPublishedScoreV3V2 } from "@desarrolloseguro/core/public-audit-published-score-v3-v2";
import {
  buildPublicAuditV2PublishedScoreV3,
  buildPublicAuditV2ScoreV3Input,
  type PublicAuditV2ScoreV3Source,
} from "./public-audit-v2-score-v3-adapter.js";

const scored = (score: number): DimensionState => ({ status: "scored", score });

function runChain(source: PublicAuditV2ScoreV3Source) {
  const input = buildPublicAuditV2ScoreV3Input(source);
  const result = assessPublicAuditScoreV3(input);
  const published = buildPublicAuditV2PublishedScoreV3(result, input);
  // Los findingId publicados del informe son los de los hallazgos activos de la evaluación.
  const findings = source.activeFindings.map((finding: ActiveFinding) => ({ findingId: finding.findingRef, status: "accredited" }));
  const parsed = parseOptionalPublishedScoreV3V2({ scoreV3: structuredClone(published) }, findings);
  return { stages: input.stages, published, parsed: parsed.scoreV3 };
}

const CLEAN: PublicAuditV2ScoreV3Source = {
  essentialObservation: "complete",
  dimensions: { privacy: scored(90), legal: scored(95), performance: scored(85) },
  consentStage: "not_applicable",
  nonExemptCookiesBeforeChoice: false,
  activeFindings: [],
};

describe("recorrido adaptador T6-0a → assessPublicAuditScoreV3 → parser publicado", () => {
  it("evaluación sin topes: publica N = M = 5, referencia null y el parser la acepta", () => {
    const evidence = runChain(CLEAN);
    expect(evidence.stages).toEqual([
      { stageRef: "consent_stage", state: "not_applicable" },
      { stageRef: "absence_notice_rule", state: "not_applicable" },
    ]);
    expect(evidence.published).toMatchObject({ resolvedChecks: 5, totalChecks: 5, appliedCapFindingRef: null });
    expect(evidence.parsed).toEqual(evidence.published);
  });

  it("tope 39 por ausencia: la referencia coincide con el hallazgo y el parser la acepta", () => {
    const evidence = runChain({
      ...CLEAN,
      consentStage: "applicable",
      activeFindings: [
        { findingRef: "tracking-before-choice", capReason: "informative_breach_accredited" },
        { findingRef: "absence-without-notice", capReason: "no_notice_non_exempt_cookies" },
      ],
    });
    expect(evidence.parsed).toMatchObject({ appliedCap: 39, score: 39, appliedCapFindingRef: "absence-without-notice" });
  });

  it("provisional con etapa indeterminada: N menor que M y el parser lo acepta", () => {
    const evidence = runChain({
      ...CLEAN,
      consentStage: "indeterminate",
      nonExemptCookiesBeforeChoice: true,
      dimensions: { privacy: scored(70), legal: scored(70), performance: { status: "not_evaluated" } },
    });
    expect(evidence.parsed).toMatchObject({ provisional: true, completeness: "partial", resolvedChecks: 2, totalChecks: 5 });
  });

  it("sin nota: el parser acepta la forma con cifras y referencia null", () => {
    const evidence = runChain({ ...CLEAN, essentialObservation: "failed" });
    expect(evidence.parsed).toMatchObject({ score: null, unavailableReason: "essential_observation_incomplete", resolvedChecks: 5 });
  });

  it("una referencia de tope que no está entre los hallazgos publicados se rechaza en el parser", () => {
    const source: PublicAuditV2ScoreV3Source = {
      ...CLEAN,
      consentStage: "applicable",
      activeFindings: [{ findingRef: "tracking before choice", capReason: "informative_breach_accredited" }],
    };
    const input = buildPublicAuditV2ScoreV3Input(source);
    const published = buildPublicAuditV2PublishedScoreV3(assessPublicAuditScoreV3(input), input);
    // Con la referencia no válida el vocabulario ya la rechaza; con una válida pero ausente de `findings`, también.
    expect(() => parseOptionalPublishedScoreV3V2({ scoreV3: published }, [{ findingId: "tracking-before-choice", status: "accredited" }])).toThrow(
      "invalid_public_audit_published_score_v3_v2",
    );
    const valid = { ...published, appliedCapFindingRef: "tracking-before-choice" };
    expect(() => parseOptionalPublishedScoreV3V2({ scoreV3: valid }, [{ findingId: "other-finding", status: "accredited" }])).toThrow(
      "invalid_public_audit_published_score_v3_v2",
    );
  });
});
