import { TRACKER_CAPTURE_ENABLED_BY_DEFAULT } from "./privacy-tracker-query-params.js";

/**
 * Bandera de la captura de parámetros de rastreadores (T4). Especificación:
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-tracker-capture-wiring.md
 *
 * Sin variable, vale la constante `TRACKER_CAPTURE_ENABLED_BY_DEFAULT` (apagada). Solo `true`/`false` son valores válidos;
 * cualquier otro aborta antes de capturar. La leen el ejecutor de navegador (captura) y el coordinador (reconocimiento).
 */
export function resolvePublicAuditV2TrackerCaptureEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_AUDIT_V2_TRACKER_CAPTURE_ENABLED;
  if (value === undefined) return TRACKER_CAPTURE_ENABLED_BY_DEFAULT;
  if (value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_audit_v2_tracker_capture_flag_invalid");
}
