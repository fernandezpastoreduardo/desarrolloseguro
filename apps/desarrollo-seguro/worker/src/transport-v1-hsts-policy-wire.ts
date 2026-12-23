import type { PublicAuditHstsPolicyV2 } from "@desarrolloseguro/core";

const MAX_MAX_AGE_SECONDS = 2_147_483_647;

/**
 * Forma estricta de la política HSTS en el canal del ejecutor (`hstsPolicy` de la sonda `headers` y `transportHsts`
 * del resultado). Cualquier clave extra, tipo o rango distinto devuelve `null`: el llamador falla cerrado.
 */
export function parseTransportV1HstsPolicyWire(value: unknown): PublicAuditHstsPolicyV2 | null {
  if (!isPlainRecord(value)) return null;
  const keys = Object.keys(value);
  if (value.state === "active") {
    if (keys.length !== 3 || !keys.includes("maxAgeSeconds") || !keys.includes("includeSubDomains")) return null;
    const { maxAgeSeconds, includeSubDomains } = value;
    if (!Number.isSafeInteger(maxAgeSeconds) || (maxAgeSeconds as number) < 0 || (maxAgeSeconds as number) > MAX_MAX_AGE_SECONDS) {
      return null;
    }
    if (typeof includeSubDomains !== "boolean") return null;
    return { state: "active", maxAgeSeconds: maxAgeSeconds as number, includeSubDomains };
  }
  if (value.state === "not_observed" || value.state === "not_evaluated") {
    return keys.length === 1 ? { state: value.state } : null;
  }
  return null;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}
