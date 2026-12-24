/**
 * Bandera de la nota parcial numérica v1 (`partialNoteV1` del informe; decisión del desarrollador 2026-12-24).
 * Apagada por defecto en código. Solo tiene efecto con la nota V3 encendida: con la nota V3 apagada, encenderla aborta el
 * arranque. Cualquier valor distinto de `true`/`false` aborta el arranque antes de abrir recursos.
 */
export function resolvePublicAuditV2PartialNoteV1Enabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_PARTIAL_NOTE_V1_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_partial_note_v1_flag_invalid");
}
