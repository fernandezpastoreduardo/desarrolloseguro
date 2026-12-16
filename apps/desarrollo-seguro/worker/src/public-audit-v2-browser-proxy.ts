/**
 * Valida la URL del proxy de egreso del navegador V2. Solo se acepta `http://host[:puerto]` sin credenciales,
 * consulta, fragmento ni ruta. Devuelve el servidor normalizado para Playwright, o null si no es válido.
 */
export function parseObservationProxyUrl(input: unknown): string | null {
  if (typeof input !== "string" || !input.startsWith("http://")) return null;
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" || url.hostname === "") return null;
  if (url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "") return null;
  if (url.pathname !== "/") return null;
  return url.origin;
}
