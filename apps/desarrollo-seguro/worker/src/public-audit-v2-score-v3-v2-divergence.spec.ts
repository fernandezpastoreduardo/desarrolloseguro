/**
 * Reproduce la diferencia vista en LAB-04: cuatro cabeceras ausentes dan 78 en la rúbrica V2 y 100 en la nota V3.
 * Causa: la tabla de dimensiones V3 del MVP asigna `security_header_absent_v1` a `outside_initial` (decisión 8 de
 * public-audit-v2-scoring-dimensions.md). Fija el comportamiento vigente, no el definitivo: la dimensión de Seguridad de
 * los dictámenes 31 y 33 está sin implementar y, cuando lo esté, este test debe cambiar.
 */
import { calculatePublicAuditDimensionScoresV3 } from "@desarrolloseguro/core/public-audit-dimension-scores-v3";
import { describe, expect, it } from "vitest";
import { buildPublicAuditScoreV3PublicationSource } from "./public-audit-v2-score-v3-source.js";
import { publishPublicAuditScoreV3 } from "./public-audit-v2-score-v3-publication.js";

/** Penalizaciones V2 del informe real: HSTS y CSP (moderadas, 8), anti-marco y Referrer-Policy (leves, 3). */
const PENALTIES = [8, 8, 3, 3];

const factGroups = PENALTIES.map((_, index) => ({ factGroupRef: `header-${index}`, causalRuleRef: "security_header_absent_v1" }));
const rubricGroups = PENALTIES.map((penalty, index) => ({
  factGroupRef: `header-${index}`,
  consequencePenalty: penalty,
  distributionPenalty: 0,
  severity: penalty === 8 ? "moderate" as const : "low" as const,
  findingIds: [`finding-${index}`],
}));

describe("nota V3 frente a rúbrica V2 con cabeceras ausentes", () => {
  it("la V2 resta 22 puntos y la V3 no resta ninguno porque las cabeceras quedan fuera de sus dimensiones", () => {
    expect(100 - PENALTIES.reduce((total, penalty) => total + penalty, 0)).toBe(78);
    expect(calculatePublicAuditDimensionScoresV3({ factGroups, rubricGroups })).toEqual({
      privacy: { status: "scored", score: 100 },
      legal: { status: "scored", score: 100 },
    });
    const published = publishPublicAuditScoreV3({
      essentialObservation: "complete",
      source: buildPublicAuditScoreV3PublicationSource({
        factGroups,
        rubricGroups,
        consentStage: "applicable",
        afterRejectObserved: true,
        nonExemptCookiesBeforeChoice: false,
      }),
    });
    expect(published.score).toBe(100);
  });
});
