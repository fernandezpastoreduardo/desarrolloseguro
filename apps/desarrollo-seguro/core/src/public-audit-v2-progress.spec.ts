import { describe, expect, it } from "vitest";
import {
  PUBLIC_AUDIT_V2_PROGRESS_CODES,
  PUBLIC_AUDIT_V2_PROGRESS_STAGES,
  PUBLIC_AUDIT_V2_PROGRESS_TERMINAL_CODES,
  isPublicAuditV2ProgressCode,
  isPublicAuditV2ProgressStage,
  publicAuditV2ProgressStageIndex,
} from "./public-audit-v2-progress.js";

describe("vocabulario de progreso V2", () => {
  it("fija el orden canónico de las siete fases, en el orden real de ejecución del motor", () => {
    expect(PUBLIC_AUDIT_V2_PROGRESS_STAGES).toEqual([
      "target_resolution", "navigation", "deterministic_checks", "capture", "consent", "luna_analysis", "assembly",
    ]);
    expect(new Set(PUBLIC_AUDIT_V2_PROGRESS_STAGES).size).toBe(7);
  });

  it("cierra los códigos: started abre la fase y los terminales son exactamente sus resultados", () => {
    expect(PUBLIC_AUDIT_V2_PROGRESS_CODES).toEqual(["started", "completed", "partial", "unavailable", "failed"]);
    expect(PUBLIC_AUDIT_V2_PROGRESS_TERMINAL_CODES).toEqual(["completed", "partial", "unavailable", "failed"]);
  });

  it("valida identificadores fuera del vocabulario sin aceptar aproximaciones", () => {
    expect(isPublicAuditV2ProgressStage("consent")).toBe(true);
    expect(isPublicAuditV2ProgressStage("persistence")).toBe(false);
    expect(isPublicAuditV2ProgressStage("Capture")).toBe(false);
    expect(isPublicAuditV2ProgressCode("unavailable")).toBe(true);
    expect(isPublicAuditV2ProgressCode("done")).toBe(false);
  });

  it("devuelve la posición canónica y rechaza una fase desconocida", () => {
    expect(PUBLIC_AUDIT_V2_PROGRESS_STAGES.map((stage) => publicAuditV2ProgressStageIndex(stage))).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(() => publicAuditV2ProgressStageIndex("persistence" as never)).toThrow("public_audit_v2_progress_stage_unknown");
  });
});
