import type { StoredProofOutcome } from "./public-audit-v2-cookieless-result.js";

/**
 * Prueba «almacenado» con criterio temporal (spec: public-audit-v2-cookieless-identifier-tracking.md, «Prueba almacenada:
 * criterio temporal»). Función pura: no toca navegador ni valores.
 *
 * - `storedFingerprints` es la instantánea de huellas tomada ANTES de iniciar la recarga.
 * - `reloadedByProvider` son las huellas de las peticiones válidas de la recarga, agrupadas por proveedor.
 * - Un proveedor es «almacenado» solo si una petición válida de la recarga lleva una huella presente en la instantánea.
 *   Así queda demostrado que el valor existía antes de que empezara esa petición.
 * - Las huellas que se devuelven son las de la recarga que coinciden: alimentan la correlación `both` por huella.
 */
export function storedProofFromReload(
  storedFingerprints: readonly string[],
  reloadedByProvider: ReadonlyMap<string, readonly string[]>,
): StoredProofOutcome {
  const stored = new Set(storedFingerprints);
  // Sin prototipo: un providerId como `__proto__` o `constructor` se guarda como clave propia, nunca como herencia.
  const fingerprintsByProvider: Record<string, string[]> = Object.create(null);
  for (const providerId of [...reloadedByProvider.keys()].sort(compareText)) {
    const matched = [...new Set((reloadedByProvider.get(providerId) ?? []).filter((fingerprint) => stored.has(fingerprint)))];
    if (matched.length > 0) fingerprintsByProvider[providerId] = matched;
  }
  return { status: "completed", providerIds: Object.keys(fingerprintsByProvider), fingerprintsByProvider };
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
