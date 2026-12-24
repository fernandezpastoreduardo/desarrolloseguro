import { describe, expect, it } from "vitest";
import {
  buildPublicAuditTechnicalCapNoteV1,
  HTTPS_EXPOSURE_DEFICIENCIES_V1,
  HTTPS_REDIRECT_MISSING_DEFICIENCY_V1,
} from "./public-audit-technical-cap-note-v1.js";

const NOTE_PREFIX = "La evaluación global está limitada a un máximo de 50 sobre 100 por una deficiencia técnica acreditada: ";
const NOTE_SUFFIX = ". Este tope se aplica al comportamiento observado en el host y flujo examinados.";

describe("buildPublicAuditTechnicalCapNoteV1 (tope técnico, dictamen 31)", () => {
  it("uses the dictamen 31 literal with the concrete deficiency for https_redirect_missing", () => {
    expect(buildPublicAuditTechnicalCapNoteV1(50, HTTPS_REDIRECT_MISSING_DEFICIENCY_V1)).toBe(
      "La evaluación global está limitada a un máximo de 50 sobre 100 por una deficiencia técnica acreditada: " +
        "la portada del sitio se sirve por HTTP, sin cifrar y sin redirección a HTTPS. " +
        "Este tope se aplica al comportamiento observado en el host y flujo examinados.",
    );
  });

  it("builds the note for any cap value the rubric can apply", () => {
    expect(buildPublicAuditTechnicalCapNoteV1(39, HTTPS_REDIRECT_MISSING_DEFICIENCY_V1)).toContain("un máximo de 39 sobre 100");
  });

  it.each([0, 101, 50.5, Number.NaN, -1])("rejects the invalid cap value %s", (cap) => {
    expect(() => buildPublicAuditTechnicalCapNoteV1(cap, HTTPS_REDIRECT_MISSING_DEFICIENCY_V1))
      .toThrow("public_audit_technical_cap_note_invalid");
  });

  it.each(["", "   "])("rejects an empty deficiency description %j instead of defaulting it", (deficiency) => {
    expect(() => buildPublicAuditTechnicalCapNoteV1(50, deficiency)).toThrow("public_audit_technical_cap_note_invalid");
  });
});

describe("literales aprobados de exposición HTTP (dictamen 34, prevalece)", () => {
  it("C1: contenido servido por HTTP", () => {
    expect(HTTPS_EXPOSURE_DEFICIENCIES_V1.served_over_http)
      .toBe("la portada del sitio se sirve por HTTP, sin cifrar y sin redirección a HTTPS");
    expect(buildPublicAuditTechnicalCapNoteV1(50, HTTPS_EXPOSURE_DEFICIENCIES_V1.served_over_http))
      .toBe(`${NOTE_PREFIX}la portada del sitio se sirve por HTTP, sin cifrar y sin redirección a HTTPS${NOTE_SUFFIX}`);
  });

  it("C2: la navegación a la portada termina en HTTP", () => {
    expect(HTTPS_EXPOSURE_DEFICIENCIES_V1.navigation_ends_http)
      .toBe("la navegación a la portada termina en una dirección HTTP, sin cifrar");
    expect(buildPublicAuditTechnicalCapNoteV1(50, HTTPS_EXPOSURE_DEFICIENCIES_V1.navigation_ends_http))
      .toBe(`${NOTE_PREFIX}la navegación a la portada termina en una dirección HTTP, sin cifrar${NOTE_SUFFIX}`);
  });

  it("C3: la portada pedida por HTTPS redirige a una dirección HTTP", () => {
    expect(HTTPS_EXPOSURE_DEFICIENCIES_V1.https_redirects_to_http)
      .toBe("la portada pedida por HTTPS redirige a una dirección HTTP, sin cifrar");
    expect(buildPublicAuditTechnicalCapNoteV1(50, HTTPS_EXPOSURE_DEFICIENCIES_V1.https_redirects_to_http))
      .toBe(`${NOTE_PREFIX}la portada pedida por HTTPS redirige a una dirección HTTP, sin cifrar${NOTE_SUFFIX}`);
  });

  it("define solo los tres casos aprobados; HTTP→HTTP a otro host no figura como exposición", () => {
    expect(Object.keys(HTTPS_EXPOSURE_DEFICIENCIES_V1).sort())
      .toEqual(["https_redirects_to_http", "navigation_ends_http", "served_over_http"]);
  });
});
