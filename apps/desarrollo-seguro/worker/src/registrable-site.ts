/**
 * Sitio registrable de un nombre de host, aproximado sin lista pública de sufijos completa: dominio de dos etiquetas
 * (`example.org`), o de tres si la segunda etiqueta es un sufijo de segundo nivel habitual (`example.co.uk`).
 * Falla cerrado: IP literales, nombres de una etiqueta, el propio sufijo o etiquetas inválidas no tienen sitio.
 * Limitación conocida: cualquier sufijo de segundo nivel no listado se trata como dominio de dos etiquetas.
 */
const SECOND_LEVEL_SUFFIXES: ReadonlySet<string> = new Set(["ac", "co", "com", "edu", "gob", "gov", "net", "org"]);
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const IPV4 = /^\d+(?:\.\d+){3}$/;

export function registrableSiteOf(hostname: string): string | null {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (IPV4.test(host)) return null;
  const labels = host.split(".");
  if (labels.length < 2 || !labels.every((label) => LABEL.test(label))) return null;
  const tld = labels[labels.length - 1] ?? "";
  const secondLevel = labels[labels.length - 2] ?? "";
  if (tld.length === 2 && SECOND_LEVEL_SUFFIXES.has(secondLevel)) {
    return labels.length >= 3 ? labels.slice(-3).join(".") : null;
  }
  return labels.slice(-2).join(".");
}

export function isSameRegistrableSite(left: string, right: string): boolean {
  const site = registrableSiteOf(left);
  return site !== null && site === registrableSiteOf(right);
}
