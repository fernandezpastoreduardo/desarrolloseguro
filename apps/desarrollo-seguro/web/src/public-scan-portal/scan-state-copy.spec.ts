import { describe, expect, it } from "vitest";
import { getEmptyStateMessage, getScanFailureMessage, UNAVAILABLE_DOMAIN_MESSAGE } from "./scan-state-copy.js";

describe("public scan state copy", () => {
  it.each([
    ["updating", "El informe aparecerá aquí cuando termine la comprobación."],
    ["unavailable", UNAVAILABLE_DOMAIN_MESSAGE],
    ["failed", "El último análisis terminó sin generar un informe."],
    ["not_scanned", "Todavía no hay un informe completo guardado para esta dirección."],
    ["unexpected-state", "Todavía no hay un informe completo guardado para esta dirección."],
  ])("preserves empty-state copy for %s", (state, expected) => {
    expect(getEmptyStateMessage(state)).toBe(expected);
  });

  it("preserves the unavailable-domain copy constant", () => {
    expect(UNAVAILABLE_DOMAIN_MESSAGE).toBe("Esta dirección no está disponible para consulta pública.");
  });

  it.each([
    ["coordinator_unavailable", "El servicio de análisis no está disponible ahora."],
    ["coordinator_socket_untrusted", "No se pudo preparar el entorno aislado de análisis."],
    ["runtime_volume_failed", "No se pudo preparar el entorno aislado de análisis."],
    ["broker_failed", "No se pudo iniciar la comprobación del dominio."],
    ["egress_failed", "No se pudo completar la conexión pública con el dominio."],
    ["executor_failed", "El análisis terminó con un error. Puedes intentarlo de nuevo."],
    ["transport_failed", "El dominio no respondió por el transporte esperado."],
  ] as const)("preserves failure copy for %s", (code, expected) => {
    expect(getScanFailureMessage(code)).toBe(expected);
  });

  it("preserves the fallback for a missing or unknown failure code", () => {
    const fallback = "El análisis terminó con un error. Puedes intentarlo de nuevo.";
    expect(getScanFailureMessage(null)).toBe(fallback);
    expect(getScanFailureMessage("unknown-code" as never)).toBe(fallback);
  });
});
