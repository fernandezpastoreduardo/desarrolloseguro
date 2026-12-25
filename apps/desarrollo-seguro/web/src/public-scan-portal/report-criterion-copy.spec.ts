import { describe, expect, it } from "vitest";
import {
  CRITERION_EXPLANATIONS,
  CRITERION_FAIL_MEANINGS,
  getCheckStatusLabel,
  getControlLabel,
  getCriterionControlIds,
  getCriterionDisplayLabel,
  getCriterionOutcome,
  getCriterionPriority,
} from "./report-criterion-copy.js";

describe("report criterion copy", () => {
  it("keeps status labels and fail-first priority", () => {
    expect(getCheckStatusLabel("pass")).toBe("Configuración observada: correcta para esta comprobación.");
    expect(getCheckStatusLabel("fail")).toBe("Problema detectado");
    expect(getCheckStatusLabel("not_applicable")).toBe("No evaluado");
    expect(getCheckStatusLabel("future_status")).toBe("Sin datos");
    expect(getCriterionPriority("fail")).toBe(0);
    expect(getCriterionPriority("unknown")).toBe(1);
    expect(getCriterionPriority("pass")).toBe(2);
    expect(getCriterionPriority("not_applicable")).toBe(3);
  });

  it("preserves outcome text for known, failed, unknown, and unknown criterion cases", () => {
    expect(getCriterionOutcome("dns-integrity", "pass")).toBe(
      "El sitio respondió con direcciones públicas durante esta comprobación; esto no confirma quién lo controla.",
    );
    expect(getCriterionOutcome("dns-integrity", "fail")).toBe(
      CRITERION_FAIL_MEANINGS["dns-integrity"],
    );
    expect(getCriterionOutcome("new-criterion", "fail")).toBe(
      "Se ha acreditado un hecho incompatible con el requisito indicado en este informe.",
    );
    expect(getCriterionOutcome("new-criterion", "unknown")).toBe(
      "No se pudo completar esta comprobación. El resultado queda desconocido y no se atribuye al sitio.",
    );
    expect(getCriterionOutcome("new-criterion", "pass")).toBe(
      "No se ha acreditado un incumplimiento en las comprobaciones realizadas.",
    );
  });

  it("keeps criterion labels, state-specific labels, and fallbacks", () => {
    expect(getCriterionDisplayLabel("initial-cookie-risk", "fallback", "pass")).toBe(
      "Sin cookies no esenciales instaladas antes de que el usuario las consienta o las rechace.",
    );
    expect(getCriterionDisplayLabel("tracking", "fallback", "pass")).toBe(
      "Sin rastreadores conocidos en la página",
    );
    expect(getCriterionDisplayLabel("dns-integrity", "fallback")).toBe(
      "El dominio tiene una dirección pública en Internet",
    );
    expect(getCriterionDisplayLabel("new-criterion", "Fallback visible")).toBe(
      "Fallback visible",
    );
  });

  it("keeps criterion explanations and control mappings", () => {
    expect(CRITERION_EXPLANATIONS["dns-integrity"]).toBe(
      "Comprobamos si el sitio tiene una dirección pública en Internet. Esto no confirma quién es su titular.",
    );
    expect(getControlLabel("DS-TLS-01")).toBe("Certificado de conexión segura");
    expect(getControlLabel("DS-NEW-01")).toBe("DS-NEW-01");
    expect(getCriterionControlIds("transport-security")).toEqual([
      "DS-TLS-01",
      "DS-TLS-02",
    ]);
    expect(getCriterionControlIds("external-service-transparency")).toEqual([]);
    expect(getCriterionControlIds("new-criterion")).toEqual([]);
  });
});
