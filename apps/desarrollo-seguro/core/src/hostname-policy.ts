const INVALID_HOSTNAME_ERROR = "invalid_hostname";
const PERCENT_ENCODING_ERROR = "hostname_percent_encoding";
/** PROVISIONAL: texto visible pendiente del dictamen del abogado (decisión 2026-12-24). */
export const HOSTNAME_PERCENT_ENCODING_MESSAGE_PROVISIONAL =
  "Dominio no válido: no se admiten caracteres codificados con «%». [PROVISIONAL: pendiente del abogado]";
const HOSTNAME_LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u;
const RESERVED_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".test",
  ".invalid",
  ".example",
  ".home.arpa",
  ".onion",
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

  if (
    hostname.length === 0 ||
    hostname.length > 253 ||
    hostname.includes(":") ||
    hostname.startsWith("[") ||
    IPV4_HOSTNAME_PATTERN.test(hostname) ||
    !hostname.includes(".") ||
    RESERVED_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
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

function invalid(): never {
  throw new Error(INVALID_HOSTNAME_ERROR);
}

function percentEncoded(): never {
  throw new Error(PERCENT_ENCODING_ERROR);
}
