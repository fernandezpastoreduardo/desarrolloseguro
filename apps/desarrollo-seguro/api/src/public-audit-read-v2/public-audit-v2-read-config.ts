export function resolvePublicAuditV2ReadEnabled(
  environment: NodeJS.ProcessEnv,
): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_READ_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_read_flag_invalid");
}
