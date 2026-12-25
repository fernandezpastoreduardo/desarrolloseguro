import { describe, expect, it } from "vitest";
import { resolvePublicAuditV2ConsentLocatorV2Enabled } from "./public-audit-v2-browser-config.js";

// Bandera del localizador de consentimiento V2 (CUB2, aprobada por la central): medir visibilidad de botones y asignar
// mechanismKey. Apagada por defecto y no se enciende en ningún despliegue.
describe("DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED", () => {
  it("is off when the variable is absent", () => {
    expect(resolvePublicAuditV2ConsentLocatorV2Enabled({})).toBe(false);
  });

  it("is off when set to false", () => {
    expect(resolvePublicAuditV2ConsentLocatorV2Enabled({ DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED: "false" })).toBe(false);
  });

  it("is on only when set to true", () => {
    expect(resolvePublicAuditV2ConsentLocatorV2Enabled({ DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED: "true" })).toBe(true);
  });

  it("aborts startup on any other value instead of guessing", () => {
    expect(() => resolvePublicAuditV2ConsentLocatorV2Enabled({ DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED: "yes" }))
      .toThrow("public_audit_v2_consent_locator_v2_flag_invalid");
  });
});
