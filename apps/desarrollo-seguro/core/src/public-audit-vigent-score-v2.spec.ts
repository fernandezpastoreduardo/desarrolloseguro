import { describe, expect, it } from "vitest";
import { resolvePublicAuditVigentScoreV2 } from "./public-audit-vigent-score-v2.js";

describe("resolvePublicAuditVigentScoreV2", () => {
  it("uses the V3 note when the report has one, marking it provisional when the scoring says so", () => {
    expect(resolvePublicAuditVigentScoreV2({
      score: { value: 90 },
      scoreV3: { score: 74, provisional: false },
    })).toEqual({ source: "v3", value: 74, provisional: false });
    expect(resolvePublicAuditVigentScoreV2({
      score: { value: 90 },
      scoreV3: { score: 100, provisional: true },
    })).toEqual({ source: "v3", value: 100, provisional: true });
  });

  it("keeps the V2 note for old reports, for flag-off reports and for an unavailable V3 note", () => {
    expect(resolvePublicAuditVigentScoreV2({ score: { value: 88 } })).toEqual({ source: "v2", value: 88 });
    expect(resolvePublicAuditVigentScoreV2({
      score: { value: null },
      scoreV3: { score: null, provisional: false },
    })).toEqual({ source: "v2", value: null });
    expect(resolvePublicAuditVigentScoreV2({
      score: { value: 60 },
      scoreV3: { score: null, provisional: false },
    })).toEqual({ source: "v2", value: 60 });
  });

  it("never reads a V3 value from a report whose V3 note is absent", () => {
    const result = resolvePublicAuditVigentScoreV2({ score: { value: 70 } });
    expect(result).not.toHaveProperty("provisional");
    expect(result.source).toBe("v2");
  });
});
