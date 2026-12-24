import { describe, expect, it } from "vitest";
import {
  isPublishedScoreRankingEligibleV2,
  parseOptionalPublishedScoreV3V2,
  PUBLIC_AUDIT_SCORE_V3_METHODOLOGY_VERSION,
} from "./public-audit-published-score-v3-v2.js";

const FINDINGS = [
  { findingId: "absence-without-notice", status: "accredited" },
  { findingId: "tracking-before-choice", status: "accredited" },
];

const SCORED = {
  score: 72,
  unavailableReason: null,
  appliedCap: null,
  coverage: 100,
  completeness: "complete",
  provisional: false,
  resolvedChecks: 5,
  totalChecks: 5,
  appliedCapFindingRef: null,
};
const CAPPED = { ...SCORED, score: 39, appliedCap: 39, appliedCapFindingRef: "absence-without-notice" };

function parse(scoreV3: unknown, findings: readonly { findingId: string; status: string }[] = FINDINGS) {
  return parseOptionalPublishedScoreV3V2({ scoreV3 }, findings);
}

describe("published score V3 V2 field (T6-0a)", () => {
  it("returns no key when the field is absent", () => {
    expect(parseOptionalPublishedScoreV3V2({}, FINDINGS)).toEqual({});
    expect(parseOptionalPublishedScoreV3V2({}, FINDINGS)).not.toHaveProperty("scoreV3");
  });

  it("accepts scored, capped, provisional and unavailable blocks with coherent counts", () => {
    expect(parse(SCORED).scoreV3).toEqual(SCORED);
    expect(parse(CAPPED).scoreV3).toEqual(CAPPED);
    expect(parse({ ...SCORED, score: 50, appliedCap: 50, appliedCapFindingRef: "tracking-before-choice", completeness: "partial", provisional: true, coverage: 66.67, resolvedChecks: 3 }).scoreV3)
      .toMatchObject({ provisional: true, resolvedChecks: 3, totalChecks: 5 });
    expect(parse({
      score: null, unavailableReason: "essential_observation_incomplete", appliedCap: null, coverage: 0,
      completeness: "partial", provisional: false, resolvedChecks: 0, totalChecks: 5, appliedCapFindingRef: null,
    }).scoreV3).toMatchObject({ score: null, resolvedChecks: 0 });
  });

  // Tabla N/M: combinaciones válidas e inválidas de cifras.
  it("accepts N/M pairs with 0 <= N <= M and M >= 1, and rejects the rest", () => {
    const valid: Array<[number, number]> = [[0, 1], [1, 1], [0, 5], [5, 5], [4, 5]];
    for (const [resolvedChecks, totalChecks] of valid) {
      expect(parse({ ...SCORED, resolvedChecks, totalChecks }).scoreV3).toMatchObject({ resolvedChecks, totalChecks });
    }
    const invalid: Array<[unknown, unknown]> = [[6, 5], [0, 0], [-1, 5], [1.5, 5], ["1", 5], [1, undefined], [undefined, 5], [5, null]];
    for (const [resolvedChecks, totalChecks] of invalid) {
      const value: Record<string, unknown> = { ...SCORED, resolvedChecks, totalChecks };
      expect(() => parse(value)).toThrow("invalid_public_audit_published_score_v3_v2");
    }
  });

  it("requires provisional to imply N < M", () => {
    expect(() => parse({ ...SCORED, completeness: "partial", provisional: true, resolvedChecks: 5, totalChecks: 5 }))
      .toThrow("invalid_public_audit_published_score_v3_v2");
  });

  it("requires appliedCapFindingRef: null when there is no cap, and a non-empty reference when there is one", () => {
    const bad: unknown[] = [
      { ...SCORED, appliedCapFindingRef: "absence-without-notice" },
      { ...CAPPED, appliedCapFindingRef: null },
      { ...CAPPED, appliedCapFindingRef: "" },
      { ...CAPPED, appliedCapFindingRef: "two words" },
      { ...CAPPED, appliedCapFindingRef: "https://example.org/x" },
      { ...CAPPED, appliedCapFindingRef: 7 },
    ];
    for (const value of bad) {
      expect(() => parse(value)).toThrow("invalid_public_audit_published_score_v3_v2");
    }
  });

  it("accepts the closed reason v3_input_unavailable with no numeric note (V3 input not buildable)", () => {
    expect(parse({
      score: null,
      unavailableReason: "v3_input_unavailable",
      appliedCap: null,
      coverage: 0,
      completeness: "partial",
      provisional: false,
      resolvedChecks: 0,
      totalChecks: 5,
      appliedCapFindingRef: null,
    }).scoreV3).toMatchObject({ score: null, unavailableReason: "v3_input_unavailable", resolvedChecks: 0 });
  });

  it("rejects a reference that is not among the published findings", () => {
    expect(() => parse(CAPPED, [{ findingId: "tracking-before-choice", status: "accredited" }]))
      .toThrow("invalid_public_audit_published_score_v3_v2");
  });

  it("rejects a reference to a published finding that is not accredited (candidate)", () => {
    const candidate = [{ findingId: "absence-without-notice", status: "candidate" }];
    expect(() => parse(CAPPED, candidate)).toThrow("invalid_public_audit_published_score_v3_v2");
    expect(() => parse(SCORED, candidate)).not.toThrow();
  });

  it("requires every field: a block missing one of the new fields is rejected", () => {
    for (const key of ["resolvedChecks", "totalChecks", "appliedCapFindingRef"] as const) {
      const { [key]: _omitted, ...missing } = SCORED;
      void _omitted;
      expect(() => parse(missing)).toThrow("invalid_public_audit_published_score_v3_v2");
    }
  });

  it("rejects the closed-vocabulary violations and extra fields", () => {
    const bad: unknown[] = [
      { ...SCORED, appliedCap: 40 },
      { ...SCORED, score: 101 },
      { ...SCORED, score: 72.5 },
      { ...SCORED, coverage: 101 },
      { ...SCORED, completeness: "sealed" },
      { ...SCORED, provisional: "false" },
      { ...SCORED, sealAllowed: false },
      { ...SCORED, text: "Nota provisional" },
      { ...SCORED, score: 60, appliedCap: 39, appliedCapFindingRef: "absence-without-notice" },
      { ...SCORED, score: null },
      [SCORED],
      "72",
      null,
    ];
    for (const value of bad) {
      expect(() => parse(value)).toThrow();
    }
  });

  describe("optional dimensions block (F3-1)", () => {
    const DIMENSIONS = {
      privacy: { status: "scored", score: 80 },
      legal: { status: "scored", score: 64 },
      performance: { status: "not_evaluated" },
    };
    const WITH_DIMENSIONS = { ...SCORED, resolvedChecks: 4, dimensions: DIMENSIONS };
    const INVALID = "invalid_public_audit_published_score_v3_v2";

    it("AC1: a nine-key block stays valid and does not return dimensions", () => {
      expect(parse(SCORED).scoreV3).toEqual(SCORED);
      expect(parse(SCORED).scoreV3).not.toHaveProperty("dimensions");
    });

    it("AC2: returns a valid dimensions block unchanged, with every state", () => {
      expect(parse(WITH_DIMENSIONS).scoreV3).toEqual(WITH_DIMENSIONS);
      const states = { privacy: { status: "not_applicable" }, legal: { status: "scored", score: 0 }, performance: { status: "scored", score: 100 } };
      expect(parse({ ...SCORED, dimensions: states }).scoreV3?.dimensions).toEqual(states);
    });

    it("AC3: rejects extra keys, unknown states, bad scores and inconsistent score fields", () => {
      const bad: unknown[] = [
        { ...DIMENSIONS, accessibility: { status: "not_evaluated" } },
        { privacy: DIMENSIONS.privacy, legal: DIMENSIONS.legal },
        { ...DIMENSIONS, privacy: { status: "unknown" } },
        { ...DIMENSIONS, privacy: { status: "scored", score: 101 } },
        { ...DIMENSIONS, privacy: { status: "scored", score: -1 } },
        { ...DIMENSIONS, privacy: { status: "scored", score: 80.5 } },
        { ...DIMENSIONS, privacy: { status: "scored", score: "80" } },
        { ...DIMENSIONS, privacy: { status: "scored" } },
        { ...DIMENSIONS, performance: { status: "not_evaluated", score: 50 } },
        { ...DIMENSIONS, performance: { status: "not_applicable", score: 50 } },
        { ...DIMENSIONS, privacy: { status: "scored", score: 80, note: "texto" } },
        { ...DIMENSIONS, privacy: "scored" },
        [DIMENSIONS],
        null,
      ];
      for (const dimensions of bad) {
        expect(() => parse({ ...SCORED, dimensions }), JSON.stringify(dimensions)).toThrow(INVALID);
      }
    });

    it("AC4: score present needs at least one resolved dimension", () => {
      const none = { privacy: { status: "not_evaluated" }, legal: { status: "not_evaluated" }, performance: { status: "not_evaluated" } };
      expect(() => parse({ ...SCORED, resolvedChecks: 2, dimensions: none })).toThrow(INVALID);
      expect(parse({ ...SCORED, resolvedChecks: 2, dimensions: { ...none, legal: { status: "not_applicable" } } }).scoreV3)
        .toHaveProperty("dimensions");
    });

    it("AC4: no_evaluable_dimensions admits no scored dimension", () => {
      const unavailable = {
        score: null, unavailableReason: "no_evaluable_dimensions", appliedCap: null, coverage: 0, completeness: "partial",
        provisional: false, resolvedChecks: 2, totalChecks: 5, appliedCapFindingRef: null,
      };
      const notScored = { privacy: { status: "not_applicable" }, legal: { status: "not_applicable" }, performance: { status: "not_evaluated" } };
      expect(parse({ ...unavailable, dimensions: notScored }).scoreV3?.dimensions).toEqual(notScored);
      expect(() => parse({ ...unavailable, dimensions: { ...notScored, privacy: { status: "scored", score: 90 } } })).toThrow(INVALID);
    });

    it("AC4: resolved dimensions never exceed resolvedChecks", () => {
      expect(() => parse({ ...SCORED, resolvedChecks: 1, dimensions: DIMENSIONS })).toThrow(INVALID);
      expect(parse({ ...SCORED, resolvedChecks: 2, dimensions: DIMENSIONS }).scoreV3).toHaveProperty("dimensions");
    });

    it("AC5: published dimensions carry only closed tokens and integers, no amounts or sanction vocabulary", () => {
      const serialized = JSON.stringify(parse(WITH_DIMENSIONS).scoreV3?.dimensions);
      const tokens = [...serialized.matchAll(/"([^"]+)"/gu)].map((match) => match[1]);
      expect(new Set(tokens)).toEqual(new Set(["privacy", "legal", "performance", "status", "score", "scored", "not_evaluated"]));
      expect(serialized).not.toMatch(/€|euro|multa|sanci|fine|penalt/iu);
    });
  });
});

describe("versión de metodología persistida (dictamen 30)", () => {
  it("es opcional: los informes anteriores no la traen y no se les añade", () => {
    expect(parse(SCORED).scoreV3).not.toHaveProperty("methodologyVersion");
  });

  it("conserva la versión vigente", () => {
    expect(PUBLIC_AUDIT_SCORE_V3_METHODOLOGY_VERSION).toBe("public-audit-score-v3-methodology-v2");
    expect(parse({ ...SCORED, methodologyVersion: "public-audit-score-v3-methodology-v2" }).scoreV3).toEqual({ ...SCORED, methodologyVersion: "public-audit-score-v3-methodology-v2" });
  });

  it.each(["public-audit-score-v3-methodology-v1", "", 2, null, undefined])("rechaza otro valor: %s", (methodologyVersion) => {
    expect(() => parse({ ...SCORED, methodologyVersion })).toThrow("invalid_public_audit_published_score_v3_v2");
  });
});

describe("contrato de rankings y comparativas", () => {
  const eligible = { score: 80, provisional: false, provisionalHttpNote: false };

  it("solo entra una cifra definitiva", () => {
    expect(isPublishedScoreRankingEligibleV2(eligible)).toBe(true);
  });

  it.each([
    ["nota provisional", { ...eligible, provisional: true }],
    ["aviso provisional por HTTP", { ...eligible, provisionalHttpNote: true }],
    ["sin nota", { ...eligible, score: null }],
  ])("no entra: %s", (_name, input) => {
    expect(isPublishedScoreRankingEligibleV2(input)).toBe(false);
  });
});
