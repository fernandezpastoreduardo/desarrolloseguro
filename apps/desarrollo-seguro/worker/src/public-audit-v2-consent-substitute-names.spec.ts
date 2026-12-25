import { describe, expect, it } from "vitest";
import { equivalentOptionKindOf, excludesAllNonNecessaryOf } from "./public-audit-v2-consent-equivalent-option.js";
import { noticeFirstLayerOf } from "./public-audit-v2-notice-probe-options.js";

const button = (text: string) => ({ role: "button", text }) as Parameters<typeof equivalentOptionKindOf>[0];
const layer = (texts: string[]) => noticeFirstLayerOf(texts, { readComplete: true, rejectDomId: false }).rejection;

describe("sustitutos de «Rechazar» (L4 y REJ2)", () => {
  it.each([
    ["Aceptar necesarias", "necessary_only"], ["Aceptar solo necesarias", "necessary_only"], ["Permitir esenciales", "necessary_only"],
    ["Aceptar cookies necesarias", "necessary_only"], ["Accept necessary cookies", "necessary_only"],
    ["Aceptar funcionales", "functional_only"], ["Aceptar cookies técnicas", "technical_only"],
    ["Solo cookies técnicas", "technical_only"], ["Solo funcionales", "functional_only"],
  ])("«%s» se pulsa como %s y la primera capa lo nombra igual", (text, kind) => {
    expect(equivalentOptionKindOf(button(text))).toBe(kind);
    expect(layer(["Aceptar todas", text])).toBe(kind);
  });

  it.each(["Aceptar todas", "Aceptar", "Solo necesarias", "Necesarias", "Aceptar necesarias y analíticas", "Rechazar"])(
    "«%s» no es un sustituto que pulsar", (text) => {
      expect(equivalentOptionKindOf(button(text))).toBeNull();
    });

  it("solo una frase expresa acredita que se excluye todo lo no necesario", () => {
    expect(excludesAllNonNecessaryOf("Si continúa, solo se instalarán las cookies estrictamente necesarias.")).toBe(true);
    expect(excludesAllNonNecessaryOf("Se rechazan todas las cookies no necesarias.")).toBe(true);
    expect(excludesAllNonNecessaryOf("No se instalan cookies de publicidad.")).toBe(false);
    expect(excludesAllNonNecessaryOf("Las cookies necesarias se instalan siempre.")).toBe(false);
    expect(excludesAllNonNecessaryOf(null)).toBe(false);
  });
});
