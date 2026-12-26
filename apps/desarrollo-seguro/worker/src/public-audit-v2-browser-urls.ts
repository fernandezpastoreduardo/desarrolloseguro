import { normalizeHostname } from "@desarrolloseguro/core";
import { COUNTING_IDENTIFIER_PARAM_NAMES } from "./public-audit-v2-identifier-param-names.js";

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
 * Indica si algún parámetro de la consulta cuyo nombre (en minúsculas) pertenece a los grupos que cuentan tiene un valor no vacío (tras trim).
 * `?id=5` (nombre ambiguo) y `?uid=` (valor vacío) dan `false`. El valor se mira solo en memoria; nunca se guarda ni se devuelve.
 */
export function hasIdentifierParam(urlInput: string): boolean {
  for (const [name, value] of new URL(urlInput).searchParams) {
    if (COUNTING_IDENTIFIER_PARAM_NAMES.has(name.toLowerCase()) && value.trim() !== "") return true;
  }
  return false;
}

/**
 * Endpoint documentado de la petición: hoy solo `/collect` de Microsoft Clarity (dictamen 49). Devuelve el literal;
 * la ruta y la consulta se descartan.
 */
export function documentedEndpointFromUrl(urlInput: string): { documentedEndpoint: "clarity_collect" } | Record<string, never> {
  const { hostname, pathname } = new URL(urlInput);
  const clarity = hostname === "clarity.ms" || hostname.endsWith(".clarity.ms");
  return clarity && pathname === "/collect" ? { documentedEndpoint: "clarity_collect" } : {};
}
