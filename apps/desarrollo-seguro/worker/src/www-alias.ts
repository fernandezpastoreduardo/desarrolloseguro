import { normalizePublicAuditHostname } from "@desarrolloseguro/core";

/** `example.org` y `www.example.org`, en cualquier sentido. Ni otros subdominios ni otros dominios. */
export function isWwwAliasPair(left: string, right: string): boolean {
  return left !== right && (left === `www.${right}` || right === `www.${left}`);
}

/** La otra forma (con o sin `www.`) de un nombre ya admitido; `null` si no pasa la misma validación que el pedido. */
export function wwwAliasOf(hostname: string): string | null {
  const alias = hostname.startsWith("www.") ? hostname.slice("www.".length) : `www.${hostname}`;
  try {
    return normalizePublicAuditHostname(alias) === alias ? alias : null;
  } catch {
    return null;
  }
}
