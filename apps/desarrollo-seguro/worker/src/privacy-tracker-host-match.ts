/**
 * Utilidades puras de hostname para el catálogo de rastreadores.
 * Nunca lanzan: cualquier entrada no válida devuelve null o false.
 */

const HOSTNAME_PATTERN = /^[a-z0-9-]+(?:\.[a-z0-9-]+)*$/;
const MAX_HOSTNAME_LENGTH = 253;

/** Normaliza un hostname: cadena, minúsculas, sin punto final. Devuelve null si no es utilizable. */
export function normalizeTrackerHostname(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const trimmed = input.trim().toLowerCase().replace(/\.$/, "");
  if (trimmed.length === 0 || trimmed.length > MAX_HOSTNAME_LENGTH) return null;
  if (!HOSTNAME_PATTERN.test(trimmed)) return null;
  return trimmed;
}

/** Normaliza un dominio de cookie: quita el punto inicial de RFC 6265 además de lo anterior. */
export function normalizeCookieDomain(input: unknown): string | null {
  if (typeof input !== "string") return null;
  return normalizeTrackerHostname(input.trim().replace(/^\./, ""));
}

/**
 * Devuelve el dominio candidato que coincide con el hostname por sufijo con límite de etiqueta:
 * `api.tracker.com` coincide con `tracker.com`; `nottracker.com` no coincide con `tracker.com`.
 * Se prueba primero el hostname completo y después cada sufijo, de más específico a más general.
 */
export function findDomainSuffixMatch(hostname: string, domains: ReadonlySet<string>): string | null {
  let candidate = hostname;
  while (candidate.length > 0) {
    if (domains.has(candidate)) return candidate;
    const dot = candidate.indexOf(".");
    if (dot === -1) return null;
    candidate = candidate.slice(dot + 1);
  }
  return null;
}

/** True si `hostname` es el dominio `domain` o un subdominio suyo, con límite de etiqueta. */
export function hostBelongsToDomain(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}
