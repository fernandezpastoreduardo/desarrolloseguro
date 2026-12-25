/** La causa «fallo de navegación» llega a las mediciones publicadas y el lector del informe la acepta. */
import {
  PUBLIC_AUDIT_ACCESSIBILITY_REASON_CODES_V1,
  PUBLIC_AUDIT_ACCESSIBILITY_REASON_STATES_V1,
} from "@desarrolloseguro/core/public-audit-accessibility-limits-v1";
import { describe, expect, it } from "vitest";

describe("causa de navegación fallida en accesibilidad", () => {
  it("es una causa cerrada propia y deja la comprobación no evaluable", () => {
    expect(PUBLIC_AUDIT_ACCESSIBILITY_REASON_CODES_V1).toContain("navigation_failed");
    expect(PUBLIC_AUDIT_ACCESSIBILITY_REASON_STATES_V1.navigation_failed).toBe("not_evaluable");
  });
});
