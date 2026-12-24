import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENV, resolvePublicAuditV2ConsentLocatorV2Enabled } from "./public-audit-v2-consent-locator-config.js";

describe("bandera DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED", () => {
  it("se llama así en el entorno", () => {
    expect(PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENV).toBe("DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED");
  });

  it("está apagada sin variable y con el valor false", () => {
    expect(resolvePublicAuditV2ConsentLocatorV2Enabled({})).toBe(false);
    expect(resolvePublicAuditV2ConsentLocatorV2Enabled({ DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED: "false" })).toBe(false);
  });

  it("solo se enciende con el valor exacto true", () => {
    expect(resolvePublicAuditV2ConsentLocatorV2Enabled({ DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED: "true" })).toBe(true);
  });

  it.each(["", "TRUE", "1", "on", "yes"])("aborta con el valor inválido %j en lugar de asumir un valor", (value) => {
    expect(() => resolvePublicAuditV2ConsentLocatorV2Enabled({ DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED: value }))
      .toThrow("public_audit_v2_consent_locator_v2_flag_invalid");
  });
});
