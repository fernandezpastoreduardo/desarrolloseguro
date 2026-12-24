import { describe, expect, it } from "vitest";
import { buildPublicAuditTechnicalCapNoteV1 } from "./public-audit-technical-cap-note-v1.js";

describe("buildPublicAuditTechnicalCapNoteV1 (tope técnico, dictamen 24 y dictamen 38 p.6)", () => {
  it("uses the approved literal with the cap value, unchanged", () => {
    expect(buildPublicAuditTechnicalCapNoteV1(50)).toBe(
      "La evaluación global está limitada a un máximo de 50 sobre 100 por una deficiencia técnica acreditada, conforme a los criterios de evaluación de DesarrolloSeguro.",
    );
  });

  it("no usa el texto anterior «por un hallazgo acreditado» en ningún tope", () => {
    for (const cap of [39, 50]) {
      expect(buildPublicAuditTechnicalCapNoteV1(cap)).not.toContain("por un hallazgo acreditado");
    }
  });

  it("builds the note for any cap value the rubric can apply", () => {
    expect(buildPublicAuditTechnicalCapNoteV1(39)).toContain("un máximo de 39 sobre 100");
  });

  it.each([0, 101, 50.5, Number.NaN, -1])("rejects the invalid cap value %s", (cap) => {
    expect(() => buildPublicAuditTechnicalCapNoteV1(cap)).toThrow("public_audit_technical_cap_note_invalid");
  });
});
