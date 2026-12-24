const INVALID_HOSTNAME_ERROR = "invalid_hostname";
const PERCENT_ENCODING_ERROR = "hostname_percent_encoding";
const RESERVED_SUFFIX_ERROR = "hostname_reserved_suffix";
/** Texto visible aprobado por el abogado (regla de «%» sobre el nombre de host, no sobre una URL completa). */
export const HOSTNAME_PERCENT_ENCODING_MESSAGE = "Dominio no válido: no se admiten caracteres codificados con «%».";
/** Texto visible aprobado por el abogado (dictamen 34, 2026-12-24; sustituye al del dictamen 29) para nombres y sufijos reservados. */
export const HOSTNAME_RESERVED_SUFFIX_MESSAGE =
  "Este nombre pertenece a un espacio reservado, especial o destinado a redes internas y no puede utilizarse para una auditoría pública.";
const HOSTNAME_LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u;
/**
 * Lista CERRADA de nombres y sufijos reservados (especificación H6). Cambiarla exige revisar
 * public-audit-v2-hostname-policy.md y la función ds_enqueue_public_audit (migración 104), que repite la lista.
 */
/** Nombres reservados que se rechazan solo en exacto (dictamen 34: el apex «home.arpa»). */
export const RESERVED_NAMES = ["localhost", "home.arpa"];
export const RESERVED_SUFFIXES = [
  ".localhost", // RFC 2606 §2 y RFC 6761 §6.3
  ".test", // RFC 2606 §2 y RFC 6761 §6.2
  ".invalid", // RFC 2606 §2 y RFC 6761 §6.4
  ".example", // RFC 2606 §2
  ".local", // RFC 6762 §3 (mDNS: nombres de enlace local, fuera del DNS global)
  ".internal", // ya rechazado por la API antes de H6; no es RFC 2606/6761 (se conserva sin cambios)
  ".home.arpa", // RFC 8375 (red doméstica); ya rechazado por la API antes de H6
  ".onion", // RFC 7686 (servicios Tor); ya rechazado por la API antes de H6
  // H-1 (decisión del desarrollador, 2026-12-24): sufijos de red privada. Amplían el dictamen 29; pendientes de anotación del abogado.
  ".lan",
  ".home",
  ".corp",
  ".intranet",
  ".localdomain",
];
const IPV4_HOSTNAME_PATTERN = /^(?:\d{1,3}\.){3}\d{1,3}$/u;

/** Canonicalizes a public DNS hostname without changing the shared legacy policy module. */
export function normalizePublicAuditHostname(input: unknown): string {
  if (typeof input !== "string") invalid();

  const trimmed = input.trim();
  // Regla de «%» (PROVISIONAL): se rechaza antes de cualquier decodificación.
  if (trimmed.includes("%")) percentEncoded();
  if (trimmed.length === 0 || /[\s/:?#@\\]/u.test(trimmed)) invalid();

  const hostnameInput = trimmed.endsWith(".") ? trimmed.slice(0, -1) : trimmed;
  if (hostnameInput.length === 0 || hostnameInput.endsWith(".")) invalid();

  let hostname: string;
  try {
    hostname = new URL(`http://${hostnameInput}`).hostname.toLowerCase();
  } catch {
    invalid();
  }

  if (isReservedHostname(hostname)) reservedSuffix();

  if (
    hostname.length === 0 ||
    hostname.length > 253 ||
    hostname.includes(":") ||
    hostname.startsWith("[") ||
    IPV4_HOSTNAME_PATTERN.test(hostname) ||
    !hostname.includes(".")
  ) {
    invalid();
  }

  const labels = hostname.split(".");
  if (labels.some((label) => label.length > 63 || !HOSTNAME_LABEL_PATTERN.test(label))) invalid();

  return hostname;
}

export function isCanonicalPublicAuditHostname(input: unknown): input is string {
  if (typeof input !== "string") return false;
  try {
    return normalizePublicAuditHostname(input) === input;
  } catch {
    return false;
  }
}

function isReservedHostname(hostname: string): boolean {
  return RESERVED_NAMES.includes(hostname) || RESERVED_SUFFIXES.some((suffix) => hostname.endsWith(suffix));
}

function invalid(): never {
  throw new Error(INVALID_HOSTNAME_ERROR);
}

function percentEncoded(): never {
  throw new Error(PERCENT_ENCODING_ERROR);
}

function reservedSuffix(): never {
  throw new Error(RESERVED_SUFFIX_ERROR);
}
