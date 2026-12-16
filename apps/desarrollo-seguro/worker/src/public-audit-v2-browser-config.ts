/**
 * Bandera del procesador V2 con navegador (W5). Apagada por defecto. Solo tiene efecto junto con
 * `DS_PUBLIC_AUDIT_V2_WORKER_ENABLED=true`: sin consumidor no se abre ninguna conexión al coordinador.
 * Cualquier valor distinto de `true`/`false` aborta el arranque antes de abrir recursos.
 */
export function resolvePublicAuditV2BrowserEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_browser_flag_invalid");
}
