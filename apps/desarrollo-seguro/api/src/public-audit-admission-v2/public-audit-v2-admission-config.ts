/** Admission is opt-in and independent from the read-only V2 flag. */
export function resolvePublicAuditV2AdmissionEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_ADMISSION_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_admission_flag_invalid");
}
