import { describe, expect, it } from "vitest";
import { resolvePublicAuditV2BrowserAccessibilityEnabled } from "./public-audit-v2-browser-config.js";

/* Bandera de la medición de accesibilidad (ACC1): apagada por defecto; solo `true` o `false` son valores válidos. */

describe("resolvePublicAuditV2BrowserAccessibilityEnabled", () => {
  it("apagada por defecto cuando la variable no está definida", () => {
    expect(resolvePublicAuditV2BrowserAccessibilityEnabled({})).toBe(false);
  });

  it("acepta true y false", () => {
    expect(resolvePublicAuditV2BrowserAccessibilityEnabled({ DS_PUBLIC_AUDIT_V2_BROWSER_ACCESSIBILITY_ENABLED: "false" })).toBe(false);
    expect(resolvePublicAuditV2BrowserAccessibilityEnabled({ DS_PUBLIC_AUDIT_V2_BROWSER_ACCESSIBILITY_ENABLED: "true" })).toBe(true);
  });

  it("cualquier otro valor impide arrancar", () => {
    for (const value of ["1", "yes", "TRUE", ""]) {
      expect(() => resolvePublicAuditV2BrowserAccessibilityEnabled({ DS_PUBLIC_AUDIT_V2_BROWSER_ACCESSIBILITY_ENABLED: value }))
        .toThrow("public_audit_v2_browser_accessibility_flag_invalid");
    }
  });
});
