import { describe, expect, it } from "vitest";
import {
  isPublicAuditLunaVisionCriteriaVersion,
  PUBLIC_AUDIT_LUNA_VISION_CRITERIA_VERSION_V1,
} from "./public-audit-luna-vision-criteria-v1.js";

describe("public audit Luna vision criteria version v1", () => {
  it("uses the initial constant and accepts only vN with N a positive integer", () => {
    expect(PUBLIC_AUDIT_LUNA_VISION_CRITERIA_VERSION_V1).toBe("v1");
    expect(isPublicAuditLunaVisionCriteriaVersion("v1")).toBe(true);
    expect(isPublicAuditLunaVisionCriteriaVersion("v12")).toBe(true);
    for (const value of ["1", "v0", "v01", "V1", "v1.0", "", 1, null]) {
      expect(isPublicAuditLunaVisionCriteriaVersion(value)).toBe(false);
    }
  });
});
