/**
 * Criterio compartido de respuesta de red (spec C2b y reglas C y D): una petición se da por efectuada solo si su
 * respuesta es real. Chromium genera por HSTS una redirección 307 interna con la cabecera `non-authoritative-reason:
 * HSTS`; esa respuesta no sale a la red, así que no es una petición al proveedor. La petición `https` que la sustituye
 * sí llega como petición propia.
 */

const HSTS_NON_AUTHORITATIVE_REASON = "hsts";

/** True si la respuesta es la redirección interna que Chromium genera por HSTS (no sale a la red). */
export function isChromiumHstsInternalRedirect(headers: Readonly<Record<string, string>>): boolean {
  const reason = headers["non-authoritative-reason"];
  return reason !== undefined && reason.trim().toLowerCase() === HSTS_NON_AUTHORITATIVE_REASON;
}

/** Decide si una respuesta del servidor es real (2xx/3xx) y no una redirección interna de Chromium por HSTS. */
export function isRealNetworkResponse(status: number, headers: Readonly<Record<string, string>>): boolean {
  if (status < 200 || status > 399) return false;
  return !isChromiumHstsInternalRedirect(headers);
}
