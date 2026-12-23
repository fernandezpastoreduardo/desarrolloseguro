/** The V2 queue consumer is opt-in and independent from admission and read flags. */
export function resolvePublicAuditV2WorkerEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_WORKER_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_worker_flag_invalid");
}

/** Hechos de transporte publicados en el informe V2 (transport_http_homepage). Apagado por defecto. */
export function resolvePublicAuditV2TransportFactsEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_worker_flag_invalid");
}
