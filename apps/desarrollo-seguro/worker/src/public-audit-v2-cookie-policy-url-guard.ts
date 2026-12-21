/**
 * Validación de URL para la lectura de la política de cookies (CP2, R5 y R6 de la spec).
 * Módulo puro: solo HTTPS, sin credenciales ni puertos no estándar, sin IP literales no públicas
 * ni nombres internos, y con dominio dentro de la lista permitida (mismo sitio o CMP reconocido).
 */
import { isIPv4, isIPv6 } from "node:net";
import { isNonPublicIpAddress } from "./public-audit-v2-cookie-policy-address-policy.js";

export type PolicyUrlRejection =
  | "invalid"
  | "scheme"
  | "credentials"
  | "port"
  | "private_address"
  | "domain";

export type PolicyUrlDecision =
  | { readonly ok: true; readonly url: URL }
  | { readonly ok: false; readonly rejection: PolicyUrlRejection };

const INTERNAL_NAME_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa", ".lan", ".intranet"];

/**
 * Comprueba una URL absoluta (o relativa a `base`) contra la lista de hosts permitidos.
 * `allowedHostnames` debe contener nombres de host en minúsculas.
 */
export function checkPolicyUrl(
  raw: string,
  allowedHostnames: ReadonlySet<string>,
  base?: string,
): PolicyUrlDecision {
  let url: URL;
  try {
    url = base === undefined ? new URL(raw) : new URL(raw, base);
  } catch {
    return { ok: false, rejection: "invalid" };
  }
  if (url.protocol !== "https:") return { ok: false, rejection: "scheme" };
  if (url.username !== "" || url.password !== "") return { ok: false, rejection: "credentials" };
  if (url.port !== "") return { ok: false, rejection: "port" };
  const hostname = url.hostname;
  if (isInternalHostname(hostname)) return { ok: false, rejection: "private_address" };
  if (!allowedHostnames.has(hostname)) return { ok: false, rejection: "domain" };
  return { ok: true, url };
}

/** Nombre de host o IP literal que apunta a una dirección no pública. */
function isInternalHostname(hostname: string): boolean {
  const bare = hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
  if (isIPv4(bare) || isIPv6(bare)) return isNonPublicIpAddress(bare);
  if (bare === "localhost" || bare === "metadata.google.internal") return true;
  if (!bare.includes(".")) return true;
  return INTERNAL_NAME_SUFFIXES.some((suffix) => bare.endsWith(suffix));
}

/** Normaliza un nombre de host de configuración (p. ej. una URL oficial de CMP) a host en minúsculas. */
export function hostnameOfOfficialUrl(officialUrl: string): string {
  const url = new URL(officialUrl);
  if (url.protocol !== "https:") {
    throw new Error("La URL oficial de un CMP reconocido debe usar HTTPS");
  }
  return url.hostname;
}
