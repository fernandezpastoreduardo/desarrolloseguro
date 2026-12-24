import { describe, expect, it } from "vitest";
import {
  PUBLIC_AUDIT_V2_FAILURE_CATEGORIES,
  PUBLIC_AUDIT_V2_FAILURE_CATEGORY_TEXTS,
  PUBLIC_AUDIT_V2_FAILURE_COMMON_PHRASE_CATEGORIES,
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

  it("publica los literales aprobados del dictamen 27-28 y deja null los que no tienen literal", () => {
    expect(PUBLIC_AUDIT_V2_FAILURE_CATEGORY_TEXTS.timeout_global)
      .toBe("No se pudo completar el trabajo dentro del tiempo máximo previsto. La observación quedó incompleta.");
    expect(PUBLIC_AUDIT_V2_FAILURE_CATEGORY_TEXTS.own_egress_failure)
      .toBe("No se pudo completar la observación debido a un problema de la infraestructura de salida de DesarrolloSeguro.");
    expect(PUBLIC_AUDIT_V2_FAILURE_CATEGORY_TEXTS.internal_failure).toBeNull();
    expect(PUBLIC_AUDIT_V2_FAILURE_CATEGORY_TEXTS.timeout_probe).toBeNull();
  });

  it("usa el texto genérico cuando la categoría es desconocida o sin literal", () => {
    expect(publicAuditV2FailureCategoryText(null)).toBe(PUBLIC_AUDIT_V2_FAILURE_UNKNOWN_CAUSE_TEXT);
    expect(publicAuditV2FailureCategoryText("internal_failure")).toBe(PUBLIC_AUDIT_V2_FAILURE_UNKNOWN_CAUSE_TEXT);
    expect(publicAuditV2FailureCategoryText("timeout_page"))
      .toBe("La página no terminó de responder dentro del tiempo previsto para esta observación. La comprobación quedó incompleta.");
    expect(PUBLIC_AUDIT_V2_FAILURE_UNKNOWN_CAUSE_TEXT).toBe("No se pudo determinar la causa del fallo de la observación.");
  });

  it("omite la frase común solo en fallos internos y de salida propia", () => {
    expect([...PUBLIC_AUDIT_V2_FAILURE_COMMON_PHRASE_CATEGORIES].sort()).toEqual(
      PUBLIC_AUDIT_V2_FAILURE_CATEGORIES.filter((c) => c !== "internal_failure" && c !== "own_egress_failure").sort(),
    );
  });
});
