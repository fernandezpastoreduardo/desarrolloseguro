/**
 * Vocabulario cerrado del progreso del análisis V2, en el orden real de ejecución del motor.
 * Es la única fuente de los identificadores: el worker, la persistencia y, más adelante, la interfaz lo importan de aquí.
 * Las fases se muestran en el orden de este array y el progreso solo puede avanzar hacia delante.
 */
export const PUBLIC_AUDIT_V2_PROGRESS_STAGES = [
  "target_resolution",
  "navigation",
  "deterministic_checks",
  "capture",
  "consent",
  "luna_analysis",
  "assembly",
] as const;

/** Códigos de resultado de una fase. `started` abre la fase; los demás son su resultado final. */
export const PUBLIC_AUDIT_V2_PROGRESS_CODES = ["started", "completed", "partial", "unavailable", "failed"] as const;

export const PUBLIC_AUDIT_V2_PROGRESS_TERMINAL_CODES = ["completed", "partial", "unavailable", "failed"] as const;

export type PublicAuditV2ProgressStage = (typeof PUBLIC_AUDIT_V2_PROGRESS_STAGES)[number];
export type PublicAuditV2ProgressCode = (typeof PUBLIC_AUDIT_V2_PROGRESS_CODES)[number];
export type PublicAuditV2ProgressTerminalCode = (typeof PUBLIC_AUDIT_V2_PROGRESS_TERMINAL_CODES)[number];

export type PublicAuditV2Progress = {
  stage: PublicAuditV2ProgressStage;
  code: PublicAuditV2ProgressCode;
};

export function isPublicAuditV2ProgressStage(value: unknown): value is PublicAuditV2ProgressStage {
  return PUBLIC_AUDIT_V2_PROGRESS_STAGES.some((stage) => stage === value);
}

export function isPublicAuditV2ProgressCode(value: unknown): value is PublicAuditV2ProgressCode {
  return PUBLIC_AUDIT_V2_PROGRESS_CODES.some((code) => code === value);
}

/** Posición de una fase en el orden canónico. Lanza con cualquier valor fuera del vocabulario. */
export function publicAuditV2ProgressStageIndex(stage: PublicAuditV2ProgressStage): number {
  const index = PUBLIC_AUDIT_V2_PROGRESS_STAGES.indexOf(stage);
  if (index < 0) throw new Error("public_audit_v2_progress_stage_unknown");
  return index;
}
