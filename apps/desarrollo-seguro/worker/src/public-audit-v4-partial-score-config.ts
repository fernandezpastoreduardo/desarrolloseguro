/**
 * Bandera de la nota parcial V4 (DIC40D; spec `public-audit-v4-partial-score.md`). Apagada por defecto, sin entrada en ningún
 * compose ni configuración de despliegue. Cualquier valor distinto de `true`/`false` aborta el arranque.
 */
export function resolvePublicAuditV4PartialScoreEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V4_PARTIAL_SCORE_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v4_partial_score_flag_invalid");
}
