export function resolvePublicAuditV2ReadEnabled(
  environment: NodeJS.ProcessEnv,
): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_READ_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_read_flag_invalid");
}

/**
 * Campos que los parsers ya desplegados rechazan (`scoreV3.methodologyVersion` y `provisional` del historial). Apagada
 * por defecto: se enciende en un despliegue posterior al que actualiza API y web. Los informes se guardan siempre con
 * la versión; la bandera solo decide si la lectura la sirve.
 */
export function resolvePublicAuditV2ProvisionalFieldsEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_PROVISIONAL_FIELDS_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_provisional_fields_flag_invalid");
}
