import { describe, expect, it } from "vitest";
import {
  PUBLIC_AUDIT_V2_FAILURE_CATEGORIES,
  PUBLIC_AUDIT_V2_FAILURE_CATEGORY_TEXTS,
  PUBLIC_AUDIT_V2_FAILURE_COMMON_PHRASE,
  PUBLIC_AUDIT_V2_FAILURE_COMMON_PHRASE_CATEGORIES,
  PUBLIC_AUDIT_V2_FAILURE_TEXTS_WITH_COMMON_PHRASE,
  PUBLIC_AUDIT_V2_FAILURE_UNKNOWN_CAUSE_TEXT,
  isPublicAuditV2FailureCategory,
  publicAuditV2FailureCategoryText,
} from "./public-audit-v2-failure-category.js";

describe("vocabulario de categorías de fallo V2", () => {
  it("fija las once categorías cerradas en orden", () => {
    expect(PUBLIC_AUDIT_V2_FAILURE_CATEGORIES).toEqual([
      "network_error", "timeout_page", "timeout_probe", "timeout_global", "timeout_model", "restricted_access",
      "reproducible_block", "unprocessable_format", "internal_failure", "own_egress_failure", "undetermined_cause",
    ]);
  });

  it("acepta solo valores del vocabulario", () => {
    expect(isPublicAuditV2FailureCategory("timeout_global")).toBe(true);
    expect(isPublicAuditV2FailureCategory("capture_failed")).toBe(false);
    expect(isPublicAuditV2FailureCategory("stack trace")).toBe(false);
    expect(isPublicAuditV2FailureCategory(null)).toBe(false);
  });

  it("publica los literales aprobados de los dictámenes 27-28 y 29.A para las once categorías", () => {
    expect(PUBLIC_AUDIT_V2_FAILURE_CATEGORY_TEXTS.timeout_global)
      .toBe("No se pudo completar el trabajo dentro del tiempo máximo previsto. La observación quedó incompleta.");
    expect(PUBLIC_AUDIT_V2_FAILURE_CATEGORY_TEXTS.own_egress_failure)
      .toBe("No se pudo completar la observación debido a un problema de la infraestructura de salida de DesarrolloSeguro.");
    expect(PUBLIC_AUDIT_V2_FAILURE_CATEGORY_TEXTS.internal_failure)
      .toBe("La observación no pudo completarse por un problema técnico de DesarrolloSeguro. Esta comprobación no se ha podido evaluar.");
    expect(PUBLIC_AUDIT_V2_FAILURE_CATEGORY_TEXTS.network_error)
      .toBe("No se pudo establecer la conexión con el servidor durante la observación. La comprobación no permite determinar si el sitio estaba disponible desde otra red. El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.");
    expect(PUBLIC_AUDIT_V2_FAILURE_CATEGORY_TEXTS.timeout_probe)
      .toBe("No se pudo completar una de las comprobaciones dentro del tiempo previsto. La observación quedó incompleta. El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.");
    expect(PUBLIC_AUDIT_V2_FAILURE_CATEGORY_TEXTS.timeout_model)
      .toBe("No se pudo completar una de las comprobaciones dentro del tiempo previsto. La observación quedó incompleta. El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.");
    expect(PUBLIC_AUDIT_V2_FAILURE_CATEGORY_TEXTS.unprocessable_format)
      .toBe("La respuesta del sitio tenía un formato que no se pudo procesar en esta observación. El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.");
    expect(PUBLIC_AUDIT_V2_FAILURE_CATEGORY_TEXTS.reproducible_block)
      .toBe("El acceso fue rechazado de forma reproducible durante la observación. El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.");
  });

  it("no deja categorías sin literal: solo el trabajo sin categoría usa el texto genérico", () => {
    for (const category of PUBLIC_AUDIT_V2_FAILURE_CATEGORIES) {
      expect(PUBLIC_AUDIT_V2_FAILURE_CATEGORY_TEXTS[category]).not.toBeNull();
    }
    expect(publicAuditV2FailureCategoryText(null)).toBe(PUBLIC_AUDIT_V2_FAILURE_UNKNOWN_CAUSE_TEXT);
  });

  it("marca los literales que ya llevan la frase común, sin repetirla", () => {
    expect(PUBLIC_AUDIT_V2_FAILURE_COMMON_PHRASE).toBe("El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.");
    expect([...PUBLIC_AUDIT_V2_FAILURE_TEXTS_WITH_COMMON_PHRASE].sort()).toEqual(
      ["network_error", "reproducible_block", "timeout_model", "timeout_probe", "unprocessable_format"],
    );
    for (const category of PUBLIC_AUDIT_V2_FAILURE_TEXTS_WITH_COMMON_PHRASE) {
      expect(PUBLIC_AUDIT_V2_FAILURE_CATEGORY_TEXTS[category]).toContain(PUBLIC_AUDIT_V2_FAILURE_COMMON_PHRASE);
    }
  });

  it("usa el texto genérico cuando la categoría es desconocida", () => {
    expect(publicAuditV2FailureCategoryText(null)).toBe(PUBLIC_AUDIT_V2_FAILURE_UNKNOWN_CAUSE_TEXT);
    expect(publicAuditV2FailureCategoryText("timeout_page"))
      .toBe("La página no terminó de responder dentro del tiempo previsto para esta observación. La comprobación quedó incompleta.");
    expect(PUBLIC_AUDIT_V2_FAILURE_UNKNOWN_CAUSE_TEXT)
      .toBe("No se pudo determinar la causa del fallo de la observación. Esta comprobación no se ha podido evaluar.");
  });

  it("«Sin causa» (dictamen 37, punto 4) es el literal de undetermined_cause y del trabajo sin categoría", () => {
    expect(PUBLIC_AUDIT_V2_FAILURE_CATEGORY_TEXTS.undetermined_cause)
      .toBe("No se pudo determinar la causa del fallo de la observación. Esta comprobación no se ha podido evaluar.");
    expect(PUBLIC_AUDIT_V2_FAILURE_UNKNOWN_CAUSE_TEXT).toBe(PUBLIC_AUDIT_V2_FAILURE_CATEGORY_TEXTS.undetermined_cause);
  });

  it("los fallos internos y de salida propia no afirman nada sobre incumplimientos", () => {
    for (const category of ["internal_failure", "own_egress_failure"] as const) {
      expect(PUBLIC_AUDIT_V2_FAILURE_CATEGORY_TEXTS[category]).not.toMatch(/incumplimiento|presencia|ausencia|cumple|infracci/u);
    }
  });

  it("omite la frase común solo en fallos internos y de salida propia", () => {
    expect([...PUBLIC_AUDIT_V2_FAILURE_COMMON_PHRASE_CATEGORIES].sort()).toEqual(
      PUBLIC_AUDIT_V2_FAILURE_CATEGORIES.filter((c) => c !== "internal_failure" && c !== "own_egress_failure").sort(),
    );
  });
});
