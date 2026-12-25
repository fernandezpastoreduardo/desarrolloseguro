/**
 * Petición adelantada del informe. El guion de arranque (boot-script.ts) la lanza en paralelo con el paquete de
 * entrada y la deja en `window`; el cliente de lectura la recoge una sola vez. Sin ella, el informe se pediría
 * después de descargar y ejecutar el paquete, y el texto principal aparecería más tarde en móvil.
 */
export const EARLY_REPORT_PROPERTY = "__dsEarlyReport";
export const REPORT_API_PATH = "/api/desarrollo-seguro/v1/public-audit-v2/reports/";

type EarlyReportRequest = { path: string; response: Promise<Response> };

/** Devuelve la respuesta adelantada de esa ruta exacta, o `null` si no la hay. Se consume: un reintento pide de nuevo. */
export function takeEarlyReportResponse(path: string, scope: object = globalThis): Promise<Response> | null {
  const holder = scope as Record<string, EarlyReportRequest | undefined>;
  const early = holder[EARLY_REPORT_PROPERTY];
  if (early === undefined || early.path !== path) return null;
  delete holder[EARLY_REPORT_PROPERTY];
  return early.response;
}
