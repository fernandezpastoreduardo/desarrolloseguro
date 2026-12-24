import { describe, expect, it } from "vitest";
import { resolvePublicAuditV2TrackerCaptureEnabled } from "./privacy-tracker-capture-config.js";

describe("tracker capture flag DS_PUBLIC_AUDIT_V2_TRACKER_CAPTURE_ENABLED", () => {
  it("is off when the variable is absent", () => {
    expect(resolvePublicAuditV2TrackerCaptureEnabled({})).toBe(false);
  });

  it("accepts only the literal true and false", () => {
    expect(resolvePublicAuditV2TrackerCaptureEnabled({ DS_PUBLIC_AUDIT_V2_TRACKER_CAPTURE_ENABLED: "false" })).toBe(false);
    expect(resolvePublicAuditV2TrackerCaptureEnabled({ DS_PUBLIC_AUDIT_V2_TRACKER_CAPTURE_ENABLED: "true" })).toBe(true);
    for (const value of ["on", "TRUE", "1", ""]) {
      expect(() => resolvePublicAuditV2TrackerCaptureEnabled({ DS_PUBLIC_AUDIT_V2_TRACKER_CAPTURE_ENABLED: value }))
        .toThrow("public_audit_v2_tracker_capture_flag_invalid");
    }
  });
});
