import { describe, expect, it } from "vitest";
import { parseOptionalPublishedScoreV4V2 } from "./public-audit-published-score-v4-v2.js";

const FINDINGS = [{ findingId: "finding-tls", status: "accredited" }, { findingId: "finding-info", status: "candidate" }];
const DIMS = {
  privacy: { status: "scored", score: 50 }, legal: { status: "scored", score: 100 },
  performance: { status: "scored", score: 90 }, security: { status: "scored", score: 80 },
};
const BASE = {
  rubricVersion: "public-audit-rubric-v4", score: 78, unavailableReason: null, appliedCap: null, coverage: 100,
  provisional: false, resolvedChecks: 4, totalChecks: 4, appliedCapFindingRef: null, dimensions: DIMS,
};
const parse = (block: Record<string, unknown>) => parseOptionalPublishedScoreV4V2({ scoreV4: block }, FINDINGS);

describe("scoreV4 publicado (DIC40D): invariantes del bloque", () => {
  it("sin bloque no añade ninguna clave", () => {
    expect(parseOptionalPublishedScoreV4V2({}, FINDINGS)).toEqual({});
  });

  it("acepta un tope con referencia a hallazgo acreditado y rechaza una referencia no acreditada", () => {
    expect(parse({ ...BASE, score: 39, appliedCap: 39, appliedCapFindingRef: "finding-tls" })).toHaveProperty("scoreV4");
    expect(() => parse({ ...BASE, score: 39, appliedCap: 39, appliedCapFindingRef: "finding-info" })).toThrow();
  });

  it("rechaza una nota por encima del tope publicado (E6)", () => {
    expect(() => parse({ ...BASE, score: 78, appliedCap: 39, appliedCapFindingRef: "finding-tls" })).toThrow();
  });

  it("rechaza una cobertura que no se reproduce desde las dimensiones (P1)", () => {
    const sinLegal = {
      privacy: { status: "scored", score: 80 }, legal: { status: "not_evaluated" },
      performance: { status: "scored", score: 60 }, security: { status: "scored", score: 80 },
    };
    expect(() => parse({ ...BASE, dimensions: sinLegal, score: 77, provisional: true, coverage: 100 })).toThrow();
    expect(parse({ ...BASE, dimensions: sinLegal, score: 77, provisional: true, coverage: 65 })).toHaveProperty("scoreV4");
  });

  it("sin nota exige un motivo y no admite provisional (P3, P5)", () => {
    expect(() => parse({ ...BASE, score: null, unavailableReason: null })).toThrow();
    expect(() => parse({ ...BASE, score: null, unavailableReason: "essential_observation_failed", provisional: true })).toThrow();
    const cobertura35 = {
      privacy: { status: "scored", score: 80 }, legal: { status: "not_evaluated" },
      performance: { status: "not_evaluated" }, security: { status: "not_evaluated" },
    };
    expect(parse({ ...BASE, dimensions: cobertura35, score: null, unavailableReason: "coverage_below_minimum", coverage: 35, provisional: false }))
      .toHaveProperty("scoreV4");
  });

  it("acepta M = 0 (sin dimensiones aplicables) solo sin nota, con cobertura 0 y motivo de cobertura", () => {
    const sinAplicables = {
      privacy: { status: "not_applicable" }, legal: { status: "not_applicable" },
      performance: { status: "not_applicable" }, security: { status: "not_applicable" },
    };
    const sinNota = { ...BASE, dimensions: sinAplicables, score: null, unavailableReason: "coverage_below_minimum", coverage: 0, resolvedChecks: 0, totalChecks: 0, provisional: false };
    expect(parse(sinNota)).toHaveProperty("scoreV4");
    expect(() => parse({ ...sinNota, score: 78, unavailableReason: null })).toThrow();
    expect(() => parse({ ...sinNota, resolvedChecks: 1 })).toThrow();
  });

  it("rechaza claves desconocidas y cualquier texto libre", () => {
    expect(() => parse({ ...BASE, comentario: "texto libre" })).toThrow();
  });

  it("acepta la equivalencia «Metodología V3» y también bloques de la pasada anterior sin ella", () => {
    expect(parse({ ...BASE, methodologyEquivalence: "Metodología V3" })).toHaveProperty("scoreV4");
    expect(parse(BASE)).toHaveProperty("scoreV4");
  });

  it("rechaza cualquier otra equivalencia, incluida una cadena vacía o el nombre de otra versión", () => {
    expect(() => parse({ ...BASE, methodologyEquivalence: "Metodología V2" })).toThrow();
    expect(() => parse({ ...BASE, methodologyEquivalence: "" })).toThrow();
    expect(() => parse({ ...BASE, methodologyEquivalence: "public-audit-rubric-v3" })).toThrow();
  });
});
