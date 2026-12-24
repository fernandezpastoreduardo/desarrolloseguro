/**
 * Recorrido integrado de las dimensiones de la nota V3 (T5c). Con observación esencial completa, cada etapa deja su evidencia:
 *   1. grupos de hechos y resultados de rúbrica → dimensiones (`buildPublicAuditScoreV3PublicationSource`);
 *   2. dimensiones, etapas y topes → bloque publicado (`publishPublicAuditScoreV3`);
 *   3. bloque → parser público del informe (ida y vuelta, con la referencia del tope validada contra los hallazgos).
 * Sin navegador ni run completo: la fixture de run completo no existe todavía en el worker (ver el informe de T5c).
 */
import { describe, expect, it } from "vitest";
import { parseOptionalPublishedScoreV3V2 } from "@desarrolloseguro/core/public-audit-published-score-v3-v2";
import { buildPublicAuditScoreV3PublicationSource } from "./public-audit-v2-score-v3-source.js";
import { publishPublicAuditScoreV3 } from "./public-audit-v2-score-v3-publication.js";

const FINDING_ID = "123e4567-e89b-42d3-a456-426614174901";
const rubric = (factGroupRef: string, severity: "none" | "low" | "moderate" | "grave" | "critical", consequencePenalty: number, findingIds: string[]) =>
  ({ factGroupRef, severity, consequencePenalty, distributionPenalty: 0, findingIds });

describe("recorrido integrado de las dimensiones de la nota V3 (T5c)", () => {
  it("etapa 1-3: almacenamiento grave acreditado → legal 50, tope 50 con su hallazgo, nota 50 provisional y referencia válida", () => {
    // Etapa 1: grupos y rúbrica → dimensiones y tope. El tope L1 exige la comprobación de ausencia de mecanismo visible
    // (SEC4W-6): etapa aplicable con motivo sin control visible y cookies no exentas reproducibles.
    const source = buildPublicAuditScoreV3PublicationSource({
      factGroups: [{ factGroupRef: "g-store", causalRuleRef: "tracker_storage_before_choice_v1" }],
      rubricGroups: [rubric("g-store", "grave", 50, [FINDING_ID])],
      consentStage: "applicable",
      consentStageMotive: "unexempt_cookies_normal_flow",
      nonExemptCookiesBeforeChoice: true,
    });
    expect(source.dimensions).toEqual({
      privacy: { status: "scored", score: 100 },
      legal: { status: "scored", score: 50 },
      performance: { status: "not_evaluated" },
    });
    expect(source.activeFindings).toEqual([{ findingRef: FINDING_ID, capReason: "non_exempt_installation_visible_or_indeterminate" }]);

    // Etapa 2: entrada → bloque publicado. Media 75 con tope 50 => 50; etapas indeterminadas => provisional, sin sello.
    const published = publishPublicAuditScoreV3({ essentialObservation: "complete", source });
    expect(published).toEqual({
      score: 50,
      unavailableReason: null,
      appliedCap: 50,
      coverage: 90,
      completeness: "partial",
      provisional: true,
      resolvedChecks: 3,
      totalChecks: 5,
      appliedCapFindingRef: FINDING_ID,
    });

    // Etapa 3: el parser público acepta el bloque con la referencia del tope entre los hallazgos del informe.
    const parsed = parseOptionalPublishedScoreV3V2(JSON.parse(JSON.stringify({ scoreV3: published })), [
      { findingId: FINDING_ID, status: "accredited" },
    ]);
    expect(parsed.scoreV3).toEqual(published);
    expect(parsed.scoreV3).not.toHaveProperty("sealAllowed");
  });

  it("sin grupos acreditados no hay tope y la nota es provisional con cobertura parcial", () => {
    const source = buildPublicAuditScoreV3PublicationSource({ factGroups: [], rubricGroups: [] });
    const published = publishPublicAuditScoreV3({ essentialObservation: "complete", source });
    expect(published).toMatchObject({ score: 100, appliedCap: null, appliedCapFindingRef: null, provisional: true });
    expect(parseOptionalPublishedScoreV3V2({ scoreV3: published }, []).scoreV3).toEqual(published);
  });

  it("con observación no completa no hay nota, aunque el tope del hallazgo siga referenciado", () => {
    const source = buildPublicAuditScoreV3PublicationSource({
      factGroups: [{ factGroupRef: "g-store", causalRuleRef: "tracker_storage_before_choice_v1" }],
      rubricGroups: [rubric("g-store", "grave", 50, [FINDING_ID])],
      consentStage: "applicable",
      consentStageMotive: "unexempt_cookies_normal_flow",
      nonExemptCookiesBeforeChoice: true,
    });
    expect(publishPublicAuditScoreV3({ essentialObservation: "incomplete", source })).toMatchObject({
      score: null, unavailableReason: "essential_observation_incomplete", appliedCap: 50, appliedCapFindingRef: FINDING_ID,
    });
  });
});
