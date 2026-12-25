/**
 * Bandera propia de la dimensión Transparencia (spec public-audit-v2-transparency.md, decisión 19). Apagada por defecto.
 * La consultará quien mida las señales; hoy no existe esa etapa, así que ningún informe lleva `transparencyMeasurement`.
 */
export function resolvePublicAuditV2TransparencyEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_TRANSPARENCY_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_transparency_flag_invalid");
}
