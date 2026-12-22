import { describe, expect, it } from "vitest";
import { normalizeNoticeLabel } from "./public-audit-v2-notice-vocabulary.js";

describe("normalización de etiquetas de aviso", () => {
  it("minúsculas, espacios colapsados y puntuación final retirada", () => {
    expect(normalizeNoticeLabel("  Aceptar   todo!:  ")).toBe("aceptar todo");
    expect(normalizeNoticeLabel("Configurar.")).toBe("configurar");
  });

  it("conserva signos internos y el espacio que quede antes de la puntuación", () => {
    expect(normalizeNoticeLabel("Rechazar. todo")).toBe("rechazar. todo");
    expect(normalizeNoticeLabel("Aceptar .")).toBe("aceptar ");
  });

  it("devuelve cadena vacía cuando solo hay puntuación", () => {
    expect(normalizeNoticeLabel("!!!...:")).toBe("");
  });

  it("procesa cadenas largas de puntuación sin retroceso excesivo", () => {
    const input = "a" + ".!:".repeat(20000) + "x";
    const started = performance.now();
    expect(normalizeNoticeLabel(input)).toBe(input.toLowerCase());
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
