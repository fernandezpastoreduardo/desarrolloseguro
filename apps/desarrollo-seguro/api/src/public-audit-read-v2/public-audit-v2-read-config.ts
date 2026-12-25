export function resolvePublicAuditV2ReadEnabled(
  environment: NodeJS.ProcessEnv,
): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_READ_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_read_flag_invalid");
}

/** Apagada hasta que Grumphya consienta publicar el resumen. Solo actúa con la lectura V2 encendida. */
export function resolvePublicAuditV2PrivateReviewEnabled(
  environment: NodeJS.ProcessEnv,
): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_PRIVATE_REVIEW_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_private_review_flag_invalid");
}
