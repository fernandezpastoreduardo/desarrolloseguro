/**
 * Bandera de la solicitud de revisión. Apagada por defecto: sin valor o con «false», la ruta no se registra
 * (404) y no se valida ni se lee configuración de correo. Cualquier otro valor detiene el arranque.
 */
export function resolvePublicReviewRequestEnabled(environment: NodeJS.ProcessEnv): boolean {
  const value = environment.DS_PUBLIC_REVIEW_REQUEST_ENABLED;
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new Error("public_review_request_flag_invalid");
}
