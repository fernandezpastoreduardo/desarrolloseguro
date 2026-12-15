import { describe, expect, it } from "vitest";
import { resolvePublicAuditV2AdmissionEnabled } from "./public-audit-v2-admission-config.js";

describe("resolvePublicAuditV2AdmissionEnabled", () => {
  it.each([[undefined, false], ["false", false], ["true", true]])("maps %s to %s", (value, expected) => {
    expect(resolvePublicAuditV2AdmissionEnabled({ DS_PUBLIC_AUDIT_V2_ADMISSION_ENABLED: value })).toBe(expected);
  });

  it.each(["", "1", "TRUE", "yes", " true"])("rejects ambiguous value %j", (value) => {
    expect(() => resolvePublicAuditV2AdmissionEnabled({ DS_PUBLIC_AUDIT_V2_ADMISSION_ENABLED: value }))
      .toThrow("public_audit_v2_admission_flag_invalid");
  });
});
