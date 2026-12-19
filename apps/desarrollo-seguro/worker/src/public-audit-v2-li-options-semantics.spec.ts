import { describe, expect, it } from "vitest";
import { classifyPublicAuditV2LiControl } from "./public-audit-v2-li-options-semantics.js";

const LI_ROW = "Interés legítimo para medición y personalización";

describe("classifyPublicAuditV2LiControl", () => {
  it("reads a direct legitimate-interest switch as active when checked and inactive when unchecked", () => {
    expect(classifyPublicAuditV2LiControl({ label: "Activar", context: LI_ROW, checked: true }))
      .toEqual({ kind: "li_option", semantics: "direct", state: "active" });
    expect(classifyPublicAuditV2LiControl({ label: "Activar", context: LI_ROW, checked: false }))
      .toEqual({ kind: "li_option", semantics: "direct", state: "inactive" });
  });

  it("inverts the semantics of an opposition control («Me opongo»)", () => {
    expect(classifyPublicAuditV2LiControl({ label: "Me opongo", context: LI_ROW, checked: true }))
      .toEqual({ kind: "li_option", semantics: "inverted", state: "inactive" });
    expect(classifyPublicAuditV2LiControl({ label: "Me opongo", context: LI_ROW, checked: false }))
      .toEqual({ kind: "li_option", semantics: "inverted", state: "active" });
  });

  it("recognises opposition labels with accents and case differences", () => {
    expect(classifyPublicAuditV2LiControl({ label: "ME OPONGO", context: "Interés Legítimo", checked: false }))
      .toEqual({ kind: "li_option", semantics: "inverted", state: "active" });
  });

  it("ignores controls whose row does not mention legitimate interest", () => {
    expect(classifyPublicAuditV2LiControl({ label: "Activar", context: "Publicidad personalizada", checked: true }))
      .toEqual({ kind: "not_li_option" });
    expect(classifyPublicAuditV2LiControl({ label: "Me opongo", context: "Publicidad personalizada", checked: true }))
      .toEqual({ kind: "not_li_option" });
  });

  it("returns unreadable when the state cannot be read, never inactive", () => {
    expect(classifyPublicAuditV2LiControl({ label: "Activar", context: LI_ROW, checked: null }))
      .toEqual({ kind: "unreadable" });
  });
});
