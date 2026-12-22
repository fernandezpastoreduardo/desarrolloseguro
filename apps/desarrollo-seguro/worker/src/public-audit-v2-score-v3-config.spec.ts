import { describe, expect, it } from "vitest";
import { resolvePublicAuditV2ScoreV3Enabled } from "./public-audit-v2-score-v3-config.js";

describe("resolvePublicAuditV2ScoreV3Enabled", () => {
  it("is off by default in code", () => {
    expect(resolvePublicAuditV2ScoreV3Enabled({})).toBe(false);
    expect(resolvePublicAuditV2ScoreV3Enabled({ DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED: "false" })).toBe(false);
  });

  it("is on only with the exact value true", () => {
    expect(resolvePublicAuditV2ScoreV3Enabled({ DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED: "true" })).toBe(true);
  });

  it("aborts on any other value instead of guessing", () => {
    for (const value of ["", "TRUE", "1", "yes", " true"]) {
      expect(() => resolvePublicAuditV2ScoreV3Enabled({ DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED: value }))
        .toThrow("public_audit_v2_score_v3_flag_invalid");
    }
  });
});
