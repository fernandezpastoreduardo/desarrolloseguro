import { describe, expect, it } from "vitest";
import { resolvePublicAuditV4PartialScoreEnabled } from "./public-audit-v4-partial-score-config.js";

describe("bandera de la nota parcial V4 (DS_PUBLIC_AUDIT_V4_PARTIAL_SCORE_ENABLED)", () => {
  it("apagada por defecto: sin variable o con false", () => {
    expect(resolvePublicAuditV4PartialScoreEnabled({})).toBe(false);
    expect(resolvePublicAuditV4PartialScoreEnabled({ DS_PUBLIC_AUDIT_V4_PARTIAL_SCORE_ENABLED: "false" })).toBe(false);
  });

  it("se enciende solo con true", () => {
    expect(resolvePublicAuditV4PartialScoreEnabled({ DS_PUBLIC_AUDIT_V4_PARTIAL_SCORE_ENABLED: "true" })).toBe(true);
  });

  it("cualquier otro valor aborta el arranque", () => {
    expect(() => resolvePublicAuditV4PartialScoreEnabled({ DS_PUBLIC_AUDIT_V4_PARTIAL_SCORE_ENABLED: "1" }))
      .toThrow("public_audit_v4_partial_score_flag_invalid");
  });
});
