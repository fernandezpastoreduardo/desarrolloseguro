import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_CURRENT_RUBRIC_VERSION } from "./public-audit-current-rubric.js";
import { PUBLIC_AUDIT_RUBRIC_VERSION_V2 } from "./public-audit-rubric-v2.js";

describe("rúbrica en vigor", () => {
  it("hoy es la v2; pasa a v3 con Seguridad en el mismo cambio que el worker", () => {
    expect(PUBLIC_AUDIT_CURRENT_RUBRIC_VERSION).toBe(PUBLIC_AUDIT_RUBRIC_VERSION_V2);
  });
});
