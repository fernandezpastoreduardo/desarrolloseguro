/**
 * Bandera de la nota V3 en el informe V2 (T5b de `agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md`,
 * decisión D-1). Apagada por defecto en código. Con ella apagada el informe no añade `scoreV3` y la nota vigente es la V2,
 * como hasta ahora. Cualquier valor distinto de `true`/`false` aborta el arranque antes de abrir recursos.
 */
export function resolvePublicAuditV2ScoreV3Enabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_SCORE_V3_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_score_v3_flag_invalid");
}

/**
 * Bandera de `scoreV3.dimensions` (F3-2). Apagada por defecto en código; `compose.production.yaml` la enciende desde 2026-12-24.
 * Solo tiene efecto con la nota V3 encendida. Cualquier valor distinto de `true`/`false` aborta el arranque.
 */
export function resolvePublicAuditV2ScoreV3DimensionsPublishEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_SCORE_V3_DIMENSIONS_PUBLISH_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_score_v3_dimensions_flag_invalid");
}
