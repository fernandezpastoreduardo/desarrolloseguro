import { describe, expect, it } from "vitest";
import { restrictSecondLayerReject } from "./public-audit-v2-consent-second-layer.js";
import { locatePublicAuditV2RejectControl } from "./public-audit-v2-consent-reject-locator.js";

/** Con controles por finalidad en el panel, solo se localiza un rechazo global. */
const located = (text: string): string => {
  const restricted = restrictSecondLayerReject([{ role: "button", text, states: {} }], true);
  return restricted.blocked ? "blocked" : locatePublicAuditV2RejectControl(restricted.nodes).status;
};

describe("rechazo global de la segunda capa: «solo lo necesario»", () => {
  it("toda combinación de solo/únicamente, artículo o «cookies» y adjetivo es global", () => {
    for (const only of ["Solo", "Únicamente"]) {
      for (const middle of ["", "las ", "cookies ", "las cookies "]) {
        for (const adjective of ["necesarias", "esenciales", "imprescindibles"]) {
          expect(located(`${only} ${middle}${adjective}`), `${only} ${middle}${adjective}`).toBe("found");
        }
      }
    }
  });

  it.each([
    "Només les galetes essencials", "Únicament les cookies imprescindibles", "Só as esenciais", "Unicamente cookies imprescindibles",
    "Funtsezko cookieak soilik", "Ezinbestekoak bakarrik", "Only the essential cookies", "Essential cookies only",
    "Seulement les cookies essentiels", "Uniquement les indispensables", "Apenas os essenciais", "Somente cookies necessários",
  ])("traducción «%s»", (text) => {
    expect(located(text)).toBe("found");
  });

  it.each([
    "Solo técnicas", "Solo las cookies técnicas", "Únicamente funcionales", "Solo cookies funcionales", "Només tècniques",
    "Only functional cookies", "Uniquement les cookies techniques", "Apenas cookies funcionais",
    "Solo necesarias y analíticas", "Aceptar solo las necesarias y todas", "Guardar solo las necesarias",
  ])("«%s» no es un rechazo global", (text) => {
    expect(located(text)).not.toBe("found");
  });
});
