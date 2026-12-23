import { describe, expect, it } from "vitest";
import {
  DIDOMI_CMP_NO_REGULATION_DISCLAIMER,
  DIDOMI_CMP_NO_REGULATION_STATEMENT,
  mapDidomiCmpStatement,
} from "./public-audit-v2-didomi-cmp-statement.js";

describe("señal informativa de regulación NONE de Didomi (dictamen 21, L1 variante 2)", () => {
  it("solo con SDK inicializado, regulation NONE y shouldUserStatusBeCollected false", () => {
    expect(mapDidomiCmpStatement({ initialized: true, regulation: "NONE", shouldUserStatusBeCollected: false })).toBe(
      "no_regulation_informative",
    );
  });

  it("cualquier otra combinación o valor no documentado no publica nada", () => {
    expect(mapDidomiCmpStatement({ initialized: false, regulation: "NONE", shouldUserStatusBeCollected: false })).toBeNull();
    expect(mapDidomiCmpStatement({ initialized: true, regulation: "GDPR", shouldUserStatusBeCollected: false })).toBeNull();
    expect(mapDidomiCmpStatement({ initialized: true, regulation: "NONE", shouldUserStatusBeCollected: true })).toBeNull();
    expect(mapDidomiCmpStatement({ initialized: true, regulation: "NONE", shouldUserStatusBeCollected: undefined })).toBeNull();
    expect(mapDidomiCmpStatement({ initialized: true, regulation: undefined, shouldUserStatusBeCollected: false })).toBeNull();
  });

  it("los literales son los aprobados", () => {
    expect(DIDOMI_CMP_NO_REGULATION_STATEMENT).toBe(
      "El gestor de consentimiento indicó que no tenía ninguna regulación activa para la sesión analizada y que no procedía recabar preferencias en ese momento.",
    );
    expect(DIDOMI_CMP_NO_REGULATION_DISCLAIMER).toBe(
      "Esta información corresponde al estado comunicado por el gestor de consentimiento y no constituye una determinación sobre la normativa aplicable al sitio web.",
    );
  });
});
