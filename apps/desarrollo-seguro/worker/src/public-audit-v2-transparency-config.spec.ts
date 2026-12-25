import { describe, expect, it } from "vitest";
import { resolvePublicAuditV2TransparencyEnabled } from "./public-audit-v2-transparency-config.js";

describe("resolvePublicAuditV2TransparencyEnabled", () => {
  it("está apagada por defecto y con \"false\"; solo \"true\" la enciende", () => {
    expect(resolvePublicAuditV2TransparencyEnabled({})).toBe(false);
    expect(resolvePublicAuditV2TransparencyEnabled({ DS_PUBLIC_AUDIT_V2_TRANSPARENCY_ENABLED: "false" })).toBe(false);
    expect(resolvePublicAuditV2TransparencyEnabled({ DS_PUBLIC_AUDIT_V2_TRANSPARENCY_ENABLED: "true" })).toBe(true);
  });

  it.each(["", "1", "TRUE"])("rechaza el valor %j", (value) => {
    expect(() => resolvePublicAuditV2TransparencyEnabled({ DS_PUBLIC_AUDIT_V2_TRANSPARENCY_ENABLED: value }))
      .toThrow("public_audit_v2_transparency_flag_invalid");
  });
});
