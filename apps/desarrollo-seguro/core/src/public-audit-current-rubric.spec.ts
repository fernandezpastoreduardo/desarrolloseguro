import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_CURRENT_RUBRIC_VERSION } from "./public-audit-current-rubric.js";
import { PUBLIC_AUDIT_RUBRIC_VERSION_V3 } from "./public-audit-rubric-v3.js";

describe("rúbrica en vigor", () => {
  it("es la v3 (Seguridad encendida)", () => {
    expect(PUBLIC_AUDIT_CURRENT_RUBRIC_VERSION).toBe(PUBLIC_AUDIT_RUBRIC_VERSION_V3);
  });
});
