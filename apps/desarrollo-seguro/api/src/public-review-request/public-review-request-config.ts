/** Token de inyección con el valor booleano de la bandera (true solo con la bandera encendida). */
export const PUBLIC_REVIEW_REQUEST_ENABLED = "PUBLIC_REVIEW_REQUEST_ENABLED";

/**
 * Bandera de la solicitud de revisión. Apagada por defecto: sin valor o con «false», la disponibilidad responde
 * {enabled:false}, el envío responde 409 «deshabilitado» y no se valida ni se lee configuración de correo.
 * Cualquier otro valor detiene el arranque.
 */
export function resolvePublicReviewRequestEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_REVIEW_REQUEST_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_review_request_flag_invalid");
}
