import { describe, expect, it } from "vitest";
import { resolvePublicAuditV2ProvisionalFieldsEnabled, resolvePublicAuditV2ReadEnabled } from "./public-audit-v2-read-config.js";

describe("resolvePublicAuditV2ReadEnabled", () => {
  it("keeps the read-only API disabled by default", () => {
    expect(resolvePublicAuditV2ReadEnabled({})).toBe(false);
    expect(resolvePublicAuditV2ReadEnabled({ DS_PUBLIC_AUDIT_V2_READ_ENABLED: "false" })).toBe(false);
  });

  it("enables the read-only API only for the literal true value", () => {
    expect(resolvePublicAuditV2ReadEnabled({ DS_PUBLIC_AUDIT_V2_READ_ENABLED: "true" })).toBe(true);
  });

  it.each(["1", "TRUE", "yes", " true "]) ("rejects ambiguous setting %s", (value) => {
    expect(() => resolvePublicAuditV2ReadEnabled({ DS_PUBLIC_AUDIT_V2_READ_ENABLED: value }))
      .toThrow("public_audit_v2_read_flag_invalid");
  });
});

describe("DS_PUBLIC_AUDIT_V2_PROVISIONAL_FIELDS_ENABLED", () => {
  it("está apagada salvo «true» y rechaza cualquier otro valor", () => {
    expect(resolvePublicAuditV2ProvisionalFieldsEnabled({})).toBe(false);
    expect(resolvePublicAuditV2ProvisionalFieldsEnabled({ DS_PUBLIC_AUDIT_V2_PROVISIONAL_FIELDS_ENABLED: "false" })).toBe(false);
    expect(resolvePublicAuditV2ProvisionalFieldsEnabled({ DS_PUBLIC_AUDIT_V2_PROVISIONAL_FIELDS_ENABLED: "true" })).toBe(true);
    expect(() => resolvePublicAuditV2ProvisionalFieldsEnabled({ DS_PUBLIC_AUDIT_V2_PROVISIONAL_FIELDS_ENABLED: "1" }))
      .toThrow("public_audit_v2_provisional_fields_flag_invalid");
  });
});
