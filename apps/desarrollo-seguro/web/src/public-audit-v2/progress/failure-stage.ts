import { PUBLIC_AUDIT_V2_STAGES, type PublicAuditV2Job } from "../public-audit-v2-admission-api.js";

export type FailureStage = (typeof PUBLIC_AUDIT_V2_STAGES)[number];

/**
 * Fase en la que se paró un trabajo fallido, a partir de la última publicada: si estaba en marcha, esa; si había
 * terminado, la siguiente (tras la última, «assembly»: el informe no llegó a guardarse). null: no se sabe.
 */
export function findFailedStage(progress: PublicAuditV2Job["progress"]): FailureStage | null {
  if (progress === null) return null;
  if (progress.code === "started" || progress.code === "failed") return progress.stage;
  return PUBLIC_AUDIT_V2_STAGES[PUBLIC_AUDIT_V2_STAGES.indexOf(progress.stage) + 1] ?? "assembly";
}
