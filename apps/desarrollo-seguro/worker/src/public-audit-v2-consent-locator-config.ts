/**
 * Bandera del localizador de rechazo v2 (lote 2, CAP3). Apagada por defecto. Agrupa tres cambios que solo existen con ella
 * encendida: el rechazo en segundo nivel dentro de un contenedor de consentimiento, el descarte de controles medidos
 * ocultos antes de localizar (y la medición de visibilidad que lo alimenta) y los reintentos de captura antes del clic.
 * Con ella apagada, el paso de rechazo se comporta como la rama principal anterior a esos cambios.
 *
 * Solo `true`/`false` son valores válidos; cualquier otro aborta antes de abrir recursos. La leen el coordinador (que la
 * reenvía al ejecutor de navegador como `--env`) y el propio ejecutor de navegador.
 */
export const PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENV = "DS_PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENABLED";

export function resolvePublicAuditV2ConsentLocatorV2Enabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment[PUBLIC_AUDIT_V2_CONSENT_LOCATOR_V2_ENV];
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_consent_locator_v2_flag_invalid");
}
