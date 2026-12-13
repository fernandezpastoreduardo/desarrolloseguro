import { describe, expect, it } from "vitest";
import { resolvePublicAuditModelAdvisoryCopyV2 } from "./public-audit-model-advisory-copy-v2.js";

describe("public audit model advisory copy V2", () => {
  it.each([
    ["external_request_after_rejection", "Solicitud de red tras el rechazo"],
    ["storage_after_rejection", "Almacenamiento tras el rechazo"],
    ["consent_signal_inconsistent", "Señales de consentimiento inconsistentes"],
    ["destination_requires_review", "Destino pendiente de atribución"],
    ["technical_result_requires_review", "Comportamiento técnico pendiente de revisión"],
    ["evidence_needs_context", "Evidencia que requiere contexto"],
  ] as const)("maps %s to fixed Spanish copy", (summaryCode, title) => {
    const copy = resolvePublicAuditModelAdvisoryCopyV2(summaryCode);
    expect(copy.title).toBe(title);
    expect(copy.description).toMatch(/no afecta a la nota/u);
  });
});
