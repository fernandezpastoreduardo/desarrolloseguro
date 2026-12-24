/**
 * Resumen seguro de una excepción para diagnóstico del worker.
 * Solo sale un nombre de un conjunto cerrado y un mensaje con caracteres simples y longitud acotada.
 * Cualquier otro mensaje (URLs, rutas, nombres de cookies, dominios, correos) se sustituye por «redacted».
 */
const SAFE_ERROR_NAMES: ReadonlySet<string> = new Set([
  "Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError", "AggregateError",
]);
const SAFE_ERROR_MESSAGE = /^[A-Za-z0-9_.:\- ]{1,120}$/u;

export type SafeErrorSummary = {
  errorName: string;
  errorMessage: string;
};

export function safeErrorSummary(error: unknown): SafeErrorSummary {
  if (!(error instanceof Error)) return { errorName: "NonError", errorMessage: "redacted" };
  return {
    errorName: SAFE_ERROR_NAMES.has(error.name) ? error.name : "CustomError",
    errorMessage: SAFE_ERROR_MESSAGE.test(error.message) ? error.message : "redacted",
  };
}

/** Línea JSON en stderr para un fallo capturado en una etapa; nunca lanza ni cambia el resultado del trabajo. */
export function writeSafeStageError(stage: "assembly" | "processor", error: unknown): void {
  try {
    process.stderr.write(`${JSON.stringify({ type: "public_audit_stage_error", stage, ...safeErrorSummary(error) })}\n`);
  } catch {
    // El diagnóstico no debe cambiar el resultado del trabajo.
  }
}
