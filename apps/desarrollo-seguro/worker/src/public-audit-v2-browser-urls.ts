import { normalizeHostname } from "@desarrolloseguro/core";

/**
 * Lista cerrada de nombres de parámetro de consulta que suelen transportar identificadores.
 * Solo se usa para marcar `hasIdentifierParam`; los nombres y valores nunca se registran.
 */
export const IDENTIFIER_PARAM_NAMES: ReadonlySet<string> = new Set([
  "id", "uid", "user_id", "userid", "cid", "clientid", "client_id", "gclid", "fbclid",
  "msclkid", "ttclid", "sid", "sessionid", "visitor", "vid", "_ga", "cd",
]);

/** Devuelve el hostname normalizado y el href de una URL http(s) válida, o null si no lo es. */
export function parseHttpTarget(targetUrl: string): { hostname: string; href: string } | null {
  try {
    const url = new URL(targetUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return { hostname: normalizeHostname(url.hostname), href: url.href };
  } catch {
    return null;
  }
}

/** Devuelve el hostname normalizado de una URL http(s), o null si no es válido. */
export function hostnameFromUrl(urlInput: string): string | null {
  try {
    const url = new URL(urlInput);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return normalizeHostname(url.hostname);
  } catch {
    return null;
  }
}

export function isHttpUrl(urlInput: string): boolean {
  try {
    const protocol = new URL(urlInput).protocol;
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Indica si algún parámetro de la consulta cuyo nombre está en la lista cerrada tiene un valor no vacío (tras trim).
 * `?id=` o `?id=%20` no cuentan. El valor se mira solo en memoria; nunca se guarda ni se devuelve.
 */
export function hasIdentifierParam(urlInput: string): boolean {
  for (const [name, value] of new URL(urlInput).searchParams) {
    if (IDENTIFIER_PARAM_NAMES.has(name.toLowerCase()) && value.trim() !== "") return true;
  }
  return false;
}
