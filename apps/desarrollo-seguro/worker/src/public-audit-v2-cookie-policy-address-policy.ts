/**
 * Clasificación de direcciones no públicas para la lectura de la política de cookies (CP2).
 * Módulo puro: no resuelve DNS ni abre conexiones. Lo usan la validación de URL y el adaptador HTTP
 * para rechazar IP privadas, de bucle local, de enlace local (incluido el metadata de nube) y de otros rangos reservados.
 */
import { isIPv4, isIPv6 } from "node:net";

/** Cuatro octetos de una IPv4 en orden de lectura (a.b.c.d). */
type Ipv4Octets = readonly [number, number, number, number];

/**
 * Tabla de rangos IPv4 no públicos o reservados: dirección base (octetos) y longitud del prefijo CIDR.
 * Se guarda en octetos numéricos, no como cadenas, para que cada base sea un valor estructurado.
 */
const PRIVATE_IPV4_RANGES: readonly (readonly [Ipv4Octets, number])[] = [
  [[0, 0, 0, 0], 8], // "este red" (RFC 791)
  [[10, 0, 0, 0], 8], // privado (RFC 1918)
  [[100, 64, 0, 0], 10], // NAT de operador (RFC 6598)
  [[127, 0, 0, 0], 8], // bucle local
  [[169, 254, 0, 0], 16], // enlace local (incluye metadata de nube)
  [[172, 16, 0, 0], 12], // privado (RFC 1918)
  [[192, 0, 0, 0], 24], // asignaciones de protocolo IETF
  [[192, 0, 2, 0], 24], // documentación (TEST-NET-1)
  [[192, 88, 99, 0], 24], // anycast de retransmisión 6to4 (RFC 7526)
  [[192, 168, 0, 0], 16], // privado (RFC 1918)
  [[198, 18, 0, 0], 15], // pruebas de benchmark
  [[198, 51, 100, 0], 24], // documentación (TEST-NET-2)
  [[203, 0, 113, 0], 24], // documentación (TEST-NET-3)
  [[224, 0, 0, 0], 4], // multicast
  [[240, 0, 0, 0], 4], // reservado
];

/** Indica si una IPv4 (en notación decimal con puntos) pertenece a un rango no público. */
export function isNonPublicIpv4(address: string): boolean {
  const value = ipv4ToInteger(address);
  if (value === null) return true;
  return PRIVATE_IPV4_RANGES.some(([base, prefix]) => {
    const baseValue = ipv4OctetsToInteger(base);
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    return (value & mask) >>> 0 === (baseValue & mask) >>> 0;
  });
}

/** Indica si una IPv6 pertenece a un rango no público, incluidas las IPv4 mapeadas no públicas. */
export function isNonPublicIpv6(address: string): boolean {
  const groups = expandIpv6(address);
  if (groups === null) return true;
  const allZeroPrefix = groups.slice(0, 5).every((group) => group === 0);
  if (allZeroPrefix && groups[5] === 0xffff) {
    const embedded = `${groups[6] >> 8}.${groups[6] & 0xff}.${groups[7] >> 8}.${groups[7] & 0xff}`;
    return isNonPublicIpv4(embedded);
  }
  if (groups.every((group) => group === 0)) return true; // ::
  if (groups.slice(0, 7).every((group) => group === 0) && groups[7] === 1) return true; // ::1
  const first = groups[0];
  if ((first & 0xffc0) === 0xfe80) return true; // fe80::/10 enlace local
  if ((first & 0xfe00) === 0xfc00) return true; // fc00::/7 único local
  if ((first & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  if (first === 0x2001 && groups[1] === 0x0db8) return true; // documentación
  if (isNat64Prefix(groups)) return true; // 64:ff9b::/96 y 64:ff9b:1::/48 (traducción NAT64)
  if (first === 0x2002) return isNonPublicIpv4(sixToFourEmbeddedIpv4(groups)); // 2002::/16 (6to4): IPv4 embebida
  if (groups.slice(0, 6).every((group) => group === 0)) {
    return isNonPublicIpv4(ipv4FromGroups(groups[6], groups[7])); // ::/96 (IPv4-compatible, en desuso): IPv4 embebida
  }
  if (first === 0x0100 && groups[1] === 0 && groups[2] === 0 && groups[3] === 0) return true; // 100::/64 (descarte, RFC 6666)
  if (first === 0x2001 && groups[1] === 0) return isTeredoNonPublic(groups); // 2001::/32 (Teredo): servidor y cliente
  // Lista de admitidos, como en pinned-dns-lookup: solo 2000::/3 (unicast global) menos sus bloques especiales.
  if ((first & 0xe000) !== 0x2000) return true;
  if (first === 0x2001 && groups[1] < 0x0200) return true; // 2001::/23 (asignaciones de protocolo IETF)
  return first === 0x3fff && groups[1] < 0x1000; // 3fff::/20 (documentación)
}

/** Teredo (2001:0000::/32): el servidor ocupa los grupos 2-3 y el cliente va ofuscado (XOR 0xffff) en los grupos 6-7. */
function isTeredoNonPublic(groups: readonly number[]): boolean {
  const server = ipv4FromGroups(groups[2], groups[3]);
  const client = ipv4FromGroups(groups[6] ^ 0xffff, groups[7] ^ 0xffff);
  return isNonPublicIpv4(server) || isNonPublicIpv4(client);
}

function ipv4FromGroups(high: number, low: number): string {
  return `${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`;
}

/** Indica si una dirección IP literal (v4 o v6) no es pública. Un texto que no es IP se considera no público. */
export function isNonPublicIpAddress(address: string): boolean {
  if (isIPv4(address)) return isNonPublicIpv4(address);
  if (isIPv6(address)) return isNonPublicIpv6(address);
  return true;
}

/** NAT64 well-known (64:ff9b::/96) y local-use (64:ff9b:1::/48): se bloquean rangos completos. */
function isNat64Prefix(groups: readonly number[]): boolean {
  const wellKnown = groups[0] === 0x64 && groups[1] === 0xff9b && groups.slice(2, 6).every((group) => group === 0);
  const localUse = groups[0] === 0x64 && groups[1] === 0xff9b && groups[2] === 0x0001;
  return wellKnown || localUse;
}

/** En 6to4 (2002:AABB:CCDD::/48) la IPv4 embebida ocupa los dos grupos que siguen al prefijo 2002. */
function sixToFourEmbeddedIpv4(groups: readonly number[]): string {
  return `${groups[1] >> 8}.${groups[1] & 0xff}.${groups[2] >> 8}.${groups[2] & 0xff}`;
}

function ipv4ToInteger(address: string): number | null {
  if (!isIPv4(address)) return null;
  const parts = address.split(".").map((part) => Number(part));
  return ipv4OctetsToInteger([parts[0], parts[1], parts[2], parts[3]]);
}

function ipv4OctetsToInteger(octets: Ipv4Octets): number {
  return ((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0;
}

/** Expande una IPv6 a sus ocho grupos de 16 bits. Devuelve null si el texto no es una IPv6 válida. */
function expandIpv6(address: string): number[] | null {
  if (!isIPv6(address)) return null;
  let text = address.toLowerCase();
  // Una IPv6 válida con punto solo puede tener una IPv4 embebida, y ocupa el tramo final tras el último ":".
  const lastColon = text.lastIndexOf(":");
  const embeddedTail = text.slice(lastColon + 1);
  if (embeddedTail.includes(".")) {
    const v4 = embeddedTail.split(".").map((part) => Number(part));
    text = text.slice(0, -embeddedTail.length) + `${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`;
  }
  const halves = text.split("::");
  const head = halves[0] === "" ? [] : halves[0].split(":");
  const tail = halves.length === 2 && halves[1] !== "" ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : head.length !== 8) return null;
  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  if (groups.length !== 8) return null;
  return groups.map((group) => Number.parseInt(group, 16));
}
