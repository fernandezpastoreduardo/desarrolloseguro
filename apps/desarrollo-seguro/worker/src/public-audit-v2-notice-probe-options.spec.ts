import { describe, expect, it } from "vitest";
import { noticeProbeOptionsOf } from "./public-audit-v2-notice-probe-options.js";

describe("opciones cerradas de un aviso a partir de los textos de sus controles", () => {
  it("devuelve aceptar, rechazar y configurar en orden fijo, sin textos", () => {
    expect(noticeProbeOptionsOf(["Configurar", "Rechazar todo", "Aceptar todas"])).toEqual(["accept", "reject", "configure"]);
  });

  it("reconoce un control de pago o suscripción", () => {
    expect(noticeProbeOptionsOf(["Aceptar", "Suscríbete sin anuncios"])).toEqual(["accept", "pay"]);
  });

  it("controles que no son de consentimiento no dan opciones", () => {
    expect(noticeProbeOptionsOf(["Ver ofertas", "Contacto"])).toEqual([]);
    expect(noticeProbeOptionsOf([])).toEqual([]);
  });
});
