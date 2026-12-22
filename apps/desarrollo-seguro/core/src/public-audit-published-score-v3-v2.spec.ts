import { describe, expect, it } from "vitest";
import { parseOptionalPublishedScoreV3V2 } from "./public-audit-published-score-v3-v2.js";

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
});
