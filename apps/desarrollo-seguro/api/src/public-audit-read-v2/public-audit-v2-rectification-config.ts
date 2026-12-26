/** Aviso de rectificación en el informe (textos del dictamen 33). Apagado por defecto hasta que se decida encenderlo. */
export function resolvePublicAuditV2RectificationNoticeEnabled(
  environment: NodeJS.ProcessEnv,
): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_RECTIFICATION_NOTICE_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_rectification_notice_flag_invalid");
}
