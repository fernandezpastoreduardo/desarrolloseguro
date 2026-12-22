import { describe, expect, it } from "vitest";
import { parseOptionalPublishedScoreV3V2 } from "./public-audit-published-score-v3-v2.js";

const SCORED = {
  score: 72,
  unavailableReason: null,
  appliedCap: null,
  coverage: 100,
  completeness: "complete",
  provisional: false,
};

function parse(scoreV3: unknown) {
  return parseOptionalPublishedScoreV3V2({ scoreV3 });
}

describe("published score V3 V2 field", () => {
  it("returns no key when the field is absent (reports from before the MVP are not recalculated)", () => {
    expect(parseOptionalPublishedScoreV3V2({})).toEqual({});
    expect(parseOptionalPublishedScoreV3V2({})).not.toHaveProperty("scoreV3");
  });

  it("accepts a complete scored note, a capped note, a provisional note and an unavailable note", () => {
    expect(parse(SCORED).scoreV3).toEqual(SCORED);
    expect(parse({ ...SCORED, score: 39, appliedCap: 39 }).scoreV3).toEqual({ ...SCORED, score: 39, appliedCap: 39 });
    expect(parse({ ...SCORED, score: 50, appliedCap: 50, completeness: "partial", provisional: true, coverage: 66.67 }).scoreV3)
      .toMatchObject({ score: 50, provisional: true, completeness: "partial", coverage: 66.67 });
    expect(parse({
      score: null,
      unavailableReason: "essential_observation_incomplete",
      appliedCap: null,
      coverage: 0,
      completeness: "partial",
      provisional: false,
    }).scoreV3).toMatchObject({ score: null, unavailableReason: "essential_observation_incomplete" });
    expect(parse({ ...SCORED, score: 0, coverage: 0 }).scoreV3).toMatchObject({ score: 0 });
  });

  it("accepts the closed reason for a V3 input that the worker cannot build, without any numeric note", () => {
    expect(parse({
      score: null,
      unavailableReason: "v3_input_unavailable",
      appliedCap: null,
      coverage: 0,
      completeness: "partial",
      provisional: false,
    }).scoreV3).toMatchObject({ score: null, unavailableReason: "v3_input_unavailable", coverage: 0 });
  });

  it("rejects values outside the closed vocabularies", () => {
    const bad = [
      { ...SCORED, appliedCap: 40 },
      { ...SCORED, appliedCap: 60 },
      { ...SCORED, score: 101 },
      { ...SCORED, score: -1 },
      { ...SCORED, score: 72.5 },
      { ...SCORED, score: "72" },
      { ...SCORED, coverage: 101 },
      { ...SCORED, coverage: -0.1 },
      { ...SCORED, coverage: Number.NaN },
      { ...SCORED, completeness: "sealed" },
      { ...SCORED, provisional: "false" },
      { score: null, unavailableReason: "customer_text_here", appliedCap: null, coverage: 0, completeness: "partial", provisional: false },
    ];
    for (const value of bad) {
      expect(() => parse(value)).toThrow("invalid_public_audit_published_score_v3_v2");
    }
  });

  it("rejects combinations that the scoring module can never produce", () => {
    const bad = [
      { ...SCORED, score: null },
      { ...SCORED, score: null, unavailableReason: null, provisional: false },
      { ...SCORED, unavailableReason: "no_evaluable_dimensions" },
      { ...SCORED, score: 60, appliedCap: 39 },
      { ...SCORED, completeness: "partial", provisional: false },
      { ...SCORED, provisional: true },
    ];
    for (const value of bad) {
      expect(() => parse(value)).toThrow();
    }
  });

  it("rejects missing fields, extra fields (including sealAllowed) and non-record values", () => {
    const { provisional: _omitted, ...missing } = SCORED;
    void _omitted;
    const bad: unknown[] = [
      missing,
      { ...SCORED, sealAllowed: false },
      { ...SCORED, text: "Nota provisional" },
      { ...SCORED, unavailableReason: undefined },
      [SCORED],
      "72",
      null,
    ];
    for (const value of bad) {
      expect(() => parse(value)).toThrow();
    }
  });
});
