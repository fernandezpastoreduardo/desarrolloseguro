import { describe, expect, it } from "vitest";
import {
  parsePublicAuditScoreV2,
  type PublicAuditScoreV2,
} from "./public-audit-score-v2.js";
import type { PublicAuditRubricGroupResultV1 } from "./public-audit-rubric-v1.js";

const RUBRIC_VERSION = "public-audit-rubric-v1";

describe("public audit score v2", () => {
  it("parses a score with one grave cap per grave group", () => {
    const groups = [group("fact-1", "grave"), group("fact-2", "none")];
    const score = scored(50, [{ factGroupRef: "fact-1", severity: "grave", maximum: 50 }]);

    expect(parsePublicAuditScoreV2(score, "complete", groups)).toEqual(score);
  });

  it("uses the stricter cap for critical groups and keeps caps per group", () => {
    const groups = [group("fact-grave", "grave"), group("fact-critical", "critical")];
    const score = scored(39, [
      { factGroupRef: "fact-grave", severity: "grave", maximum: 50 },
      { factGroupRef: "fact-critical", severity: "critical", maximum: 39 },
    ]);

    const canonicalCaps = parsePublicAuditScoreV2(score, "complete", groups).severityCaps;
    expect(canonicalCaps).toHaveLength(2);
    expect(parsePublicAuditScoreV2(scored(39, [...score.severityCaps].reverse()), "complete", groups).severityCaps)
      .toEqual(canonicalCaps);
    expect(() => parsePublicAuditScoreV2(scored(40, score.severityCaps), "complete", groups)).toThrow();
  });

  it("does not create caps from groups without confirmed accredited severity", () => {
    const groups = [group("candidate-group", "none")];
    expect(parsePublicAuditScoreV2(scored(100, []), "complete", groups).severityCaps).toEqual([]);
  });

  it.each([
    { policyVersion: "public-audit-score-v1" },
    { unknown: true },
    { rubricVersion: "" },
  ])("rejects unknown versions and extra fields: %o", (override) => {
    const score = { ...scored(100, []), ...override };
    expect(() => parsePublicAuditScoreV2(score, "complete", [])).toThrow("public_audit_score_v2_invalid");
  });

  it("rejects omitted, extra, duplicate, or tampered group caps", () => {
    const groups = [group("fact-1", "grave"), group("fact-2", "critical")];
    const correctCaps = [
      { factGroupRef: "fact-1", severity: "grave" as const, maximum: 50 as const },
      { factGroupRef: "fact-2", severity: "critical" as const, maximum: 39 as const },
    ];
    const missing = scored(39, correctCaps.slice(0, 1));
    expect(() => parsePublicAuditScoreV2(missing, "complete", groups)).toThrow();

    const duplicate = scored(39, [...correctCaps, correctCaps[0]!]);
    expect(() => parsePublicAuditScoreV2(duplicate, "complete", groups)).toThrow();

    const tampered = scored(39, [
      { factGroupRef: "fact-1", severity: "critical", maximum: 39 },
      correctCaps[1]!,
    ]);
    expect(() => parsePublicAuditScoreV2(tampered, "complete", groups)).toThrow();
  });

  it("requires essential coverage and a null value for a non-evaluable score", () => {
    const groups = [group("fact-1", "grave")];
    const nonEvaluable: PublicAuditScoreV2 = {
      policyVersion: "public-audit-score-v2",
      rubricVersion: RUBRIC_VERSION,
      state: "not_evaluable",
      value: null,
      reasonCodes: ["essential_observation_incomplete"],
      severityCaps: [{ factGroupRef: "fact-1", severity: "grave", maximum: 50 }],
    };

    expect(parsePublicAuditScoreV2(nonEvaluable, "incomplete", groups)).toEqual(nonEvaluable);
    expect(() => parsePublicAuditScoreV2(scored(50, nonEvaluable.severityCaps), "incomplete", groups)).toThrow();

    const missingReason = { ...nonEvaluable, reasonCodes: ["assessment_incomplete"] };
    expect(() => parsePublicAuditScoreV2(missingReason, "incomplete", groups)).toThrow();
    const numericNotEvaluable = { ...nonEvaluable, value: 50 };
    expect(() => parsePublicAuditScoreV2(numericNotEvaluable, "incomplete", groups)).toThrow();
    expect(() => parsePublicAuditScoreV2(nonEvaluable, "complete", groups)).toThrow();
  });

  it("rejects duplicate or unknown reason codes and invalid values", () => {
    const invalidReasons = { ...scored(80, []), reasonCodes: ["assessment_incomplete", "assessment_incomplete"] };
    expect(() => parsePublicAuditScoreV2(invalidReasons, "complete", [])).toThrow();
    const unknownReason = { ...scored(80, []), reasonCodes: ["not_a_reason"] };
    expect(() => parsePublicAuditScoreV2(unknownReason, "complete", [])).toThrow();
    expect(() => parsePublicAuditScoreV2(scored(101, []), "complete", [])).toThrow();
  });
});

function scored(value: number, severityCaps: PublicAuditScoreV2["severityCaps"]): PublicAuditScoreV2 {
  return {
    policyVersion: "public-audit-score-v2",
    rubricVersion: RUBRIC_VERSION,
    state: "scored",
    value,
    reasonCodes: [],
    severityCaps,
  };
}

function group(factGroupRef: string, severity: PublicAuditRubricGroupResultV1["severity"]): PublicAuditRubricGroupResultV1 {
  return { factGroupRef, severity, consequencePenalty: 0, scalePenalty: 0, findingIds: [] };
}
