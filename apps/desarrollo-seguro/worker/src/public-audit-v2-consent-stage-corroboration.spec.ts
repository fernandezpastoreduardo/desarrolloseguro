import { describe, expect, it } from "vitest";
import { isAmbiguousCorroborated } from "./public-audit-v2-consent-stage-corroboration.js";
import { contextlessControl } from "./public-audit-v2-consent-stage-observation-fixtures.js";
import { ambiguousControl, configureControlIn, rejectControlIn } from "./public-audit-v2-consent-stage-publication-fixtures.js";

describe("corroboración de controles ambiguous (T2b-4, sección 3 de la spec de integración)", () => {
  it("sin controles ambiguous la carga no necesita corroboración", () => {
    expect(isAmbiguousCorroborated([], null)).toBe(true);
    expect(isAmbiguousCorroborated([rejectControlIn()], null)).toBe(true);
  });

  it("un ambiguous solo, sin otro control con contexto en su mecanismo, no se corrobora", () => {
    expect(isAmbiguousCorroborated([ambiguousControl()], null)).toBe(false);
  });

  it("un ambiguous se corrobora con otro control con contexto en el mismo mecanismo", () => {
    expect(isAmbiguousCorroborated([ambiguousControl("cmp-a"), rejectControlIn("cmp-a")], null)).toBe(true);
    expect(isAmbiguousCorroborated([configureControlIn(), ambiguousControl()], null)).toBe(true);
  });

  it("un control con contexto en otro mecanismo no corrobora el ambiguous", () => {
    expect(isAmbiguousCorroborated([ambiguousControl("cmp-a"), rejectControlIn("cmp-b")], null)).toBe(false);
  });

  it("un control sin contexto no corrobora el ambiguous del mismo mecanismo", () => {
    expect(isAmbiguousCorroborated([ambiguousControl("cmp-a"), contextlessControl("Rechazar")], null)).toBe(false);
  });

  it("si alguno de los ambiguous no se corrobora, la carga no queda corroborada", () => {
    const nodes = [ambiguousControl("cmp-a"), rejectControlIn("cmp-a"), ambiguousControl("cmp-b")];
    expect(isAmbiguousCorroborated(nodes, null)).toBe(false);
  });

  it("los nodos sin clave de mecanismo pertenecen al mismo mecanismo por defecto", () => {
    const withoutKey = { role: "button", text: "Rechazar", consentContainer: true };
    expect(isAmbiguousCorroborated([ambiguousControl(null), withoutKey], null)).toBe(true);
  });
});
