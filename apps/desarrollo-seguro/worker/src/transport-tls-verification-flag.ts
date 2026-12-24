/**
 * Bandera de la verificación TLS propia del proceso de confianza, con el mismo nombre y semántica que T1b: ausente o
 * `false`, apagada; `true`, encendida; cualquier otro valor aborta el arranque.
 */
export function resolveTransportTlsVerificationEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_TRANSPORT_TLS_VERIFICATION_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("transport_tls_verification_flag_invalid");
}
