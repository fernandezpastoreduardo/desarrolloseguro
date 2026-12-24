import { describe, expect, it } from "vitest";
import { resolvePublicAuditV2PartialNoteV1Enabled } from "./public-audit-v2-partial-note-v1-config.js";

describe("resolvePublicAuditV2PartialNoteV1Enabled", () => {
  it("is off by default in code and with the exact value false", () => {
    expect(resolvePublicAuditV2PartialNoteV1Enabled({})).toBe(false);
    expect(resolvePublicAuditV2PartialNoteV1Enabled({ DS_PUBLIC_AUDIT_V2_PARTIAL_NOTE_V1_ENABLED: "false" })).toBe(false);
  });

  it("is on only with the exact value true and aborts on any other value", () => {
    expect(resolvePublicAuditV2PartialNoteV1Enabled({ DS_PUBLIC_AUDIT_V2_PARTIAL_NOTE_V1_ENABLED: "true" })).toBe(true);
    for (const value of ["", "TRUE", "1", "on", " true"]) {
      expect(() => resolvePublicAuditV2PartialNoteV1Enabled({ DS_PUBLIC_AUDIT_V2_PARTIAL_NOTE_V1_ENABLED: value }))
        .toThrow("public_audit_v2_partial_note_v1_flag_invalid");
    }
  });
});
